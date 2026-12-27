"use client";

import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { Check, Loader2, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { describeMerge, describeUploads } from "@/lib/cloud-switch/describe";
import type { Winner } from "@/lib/cloud-switch/merge-plan";
import { applySwitch, bringFilesHere, previewSwitch, type Leaving, type SwitchPreview, type SyncTarget } from "@/lib/cloud-switch/switch";
import { logger } from "@/lib/shared/logger";
import { cn } from "@/lib/shared/utils";
import { savedServer, saveServer, type ServerConfig } from "@/lib/shared/server-config";
import { storageMode } from "@/lib/shared/storage-mode";
import { createClient, createTrialClient } from "@/lib/supabase/client";

import { ServerForm } from "./ServerForm";

type Step =
  | { name: "server" }
  /** Bringing over files that are only in the account about to be left. */
  | { name: "files"; server: ServerConfig; done: number; total: number }
  | { name: "files-missing"; server: ServerConfig; failed: number }
  | { name: "sign-in"; server: ServerConfig; error?: string }
  | { name: "checking"; server: ServerConfig }
  | { name: "preview"; target: SyncTarget; preview: SwitchPreview }
  | { name: "switching" }
  | { name: "failed"; server: ServerConfig; doing: "check" | "switch"; reason: string; retry: () => void };

const TITLES: Record<Step["name"], string> = {
  server: "Set up cloud sync",
  files: "Getting your files",
  "files-missing": "Some files are missing",
  "sign-in": "Sign in",
  checking: "Checking your data",
  preview: "What will happen",
  switching: "Setting up sync",
  failed: "Nothing was changed",
};

/** Restarts the app: every query, id and connection is read again for the new mode. */
export const restart = () => window.location.assign("/");

/**
 * Sets up cloud sync, or edits it. Either way it signs in, compares both sides,
 * says what will happen, and only then changes anything.
 */
export function CloudSwitchDialog({ open, editing, onOpenChange }: { open: boolean; editing?: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? <CloudSwitch editing={editing} close={() => onOpenChange(false)} /> : null}
    </Dialog>
  );
}

function CloudSwitch({ close, editing }: { close: () => void; editing?: boolean }) {
  // What is typed here is only tried out. The server in use stays until `applySwitch`.
  const [step, setStep] = useState<Step>(() => {
    const server = savedServer();
    return server && !editing ? { name: "sign-in", server } : { name: "server" };
  });
  const [winner, setWinner] = useState<Winner>("account");
  const [typed, setTyped] = useState(savedServer);
  const signedIn = useRef<SyncTarget | null>(null);
  const mounted = useRef(true);

  const check = async (server: ServerConfig, open: () => Promise<SyncTarget | null>) => {
    setStep({ name: "checking", server });
    try {
      const target = await open();
      if (!target) return setStep({ name: "sign-in", server });
      const preview = await previewSwitch(target);
      if (mounted.current) setStep({ name: "preview", target, preview });
    } catch (error) {
      logger.error("Checking the account failed:", error);
      if (mounted.current) setStep({ name: "failed", server, doing: "check", reason: reasonFor(error), retry: () => void check(server, open) });
    }
  };

  // Backing out leaves the device as it was, so the sign-in made here ends too.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      void signedIn.current?.client.auth.signOut({ scope: "local" });
    };
  }, []);

  const signIn = async (server: ServerConfig, email: string, password: string) => {
    const client = createTrialClient(server);
    try {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error || !data.user || !data.session) return setStep({ name: "sign-in", server, error: error ? reasonFor(error) : "Couldn't sign in." });
      const target: SyncTarget = { server, client, session: data.session, account: { id: data.user.id, email: data.user.email ?? email } };
      if (!mounted.current) return void client.auth.signOut({ scope: "local" });
      signedIn.current = target;
      await check(server, async () => target);
    } catch (failure) {
      setStep({ name: "sign-in", server, error: reasonFor(failure) });
    }
  };

  /** The account in use, with new details. Null when it is signed out. */
  const withCurrentAccount = async (server: ServerConfig): Promise<SyncTarget | null> => {
    const { data: { session } } = await createClient().auth.getSession();
    if (!session) return null;
    const client = createTrialClient(server);
    // Asks Supabase about the session, so a wrong key shows up here.
    const { error } = await client.auth.setSession(session);
    if (error) throw error;
    return { server, client, session, current: true, account: { id: session.user.id, email: session.user.email ?? "" } };
  };

  /** Only the old account's session can fetch its files, so that comes before the new sign-in. */
  const leaveFor = async (server: ServerConfig) => {
    setStep({ name: "files", server, done: 0, total: 0 });
    try {
      const failed = await bringFilesHere((done, total) => mounted.current && setStep({ name: "files", server, done, total }));
      if (mounted.current) setStep(failed > 0 ? { name: "files-missing", server, failed } : { name: "sign-in", server });
    } catch (error) {
      logger.error("Fetching files failed:", error);
      if (mounted.current) setStep({ name: "failed", server, doing: "check", reason: reasonFor(error), retry: () => void leaveFor(server) });
    }
  };

  const next = (server: ServerConfig) => {
    setTyped(server);
    const current = savedServer();
    if (storageMode() === "offline") {
      saveServer(server);
      return setStep({ name: "sign-in", server });
    }
    if (current?.supabaseUrl !== server.supabaseUrl) return void leaveFor(server);
    if (editing && current.publishableKey === server.publishableKey && current.powersyncUrl === server.powersyncUrl) return close();
    void check(server, () => withCurrentAccount(server));
  };

  const apply = async (target: SyncTarget, preview: SwitchPreview) => {
    setStep({ name: "switching" });
    // Closing from here on must not sign out: the rows may already have moved.
    const kept = signedIn.current;
    signedIn.current = null;
    try {
      await applySwitch(target, preview, winner);
      restart();
    } catch (error) {
      signedIn.current = kept;
      logger.error("Setting up cloud sync failed:", error);
      setStep({ name: "failed", server: target.server, doing: "switch", reason: reasonFor(error), retry: () => void check(target.server, async () => target) });
    }
  };

  return (
    <DialogContent className="sm:max-w-md" showCloseButton={step.name !== "switching"}>
      <DialogTitle>{step.name === "server" && editing ? "Edit cloud sync" : TITLES[step.name]}</DialogTitle>
      {step.name === "server" ? <ServerForm server={typed} editing={editing} onNext={next} onOtherAccount={editing && typed ? () => void leaveFor(savedServer() ?? typed) : undefined} /> : null}
      {step.name === "files" ? <Working>{step.total > 0 ? `Downloading file ${Math.min(step.done + 1, step.total)} of ${step.total} from your current account.` : "Checking for files that are only in your current account."}</Working> : null}
      {step.name === "files-missing" ? (
        <>
          <DialogDescription>
            {step.failed} {step.failed === 1 ? "file is" : "files are"} only in your current account and couldn&apos;t download. If you go on, {step.failed === 1 ? "it stays" : "they stay"} there and won&apos;t open in the new one.
          </DialogDescription>
          <Buttons>
            <Button variant="ghost" onClick={() => setStep({ name: "sign-in", server: step.server })}>Go on without</Button>
            <Button onClick={() => void leaveFor(step.server)}>Try again</Button>
          </Buttons>
        </>
      ) : null}
      {step.name === "sign-in" ? <SignIn server={step.server} error={step.error} onChangeServer={() => setStep({ name: "server" })} onSubmit={(email, password) => signIn(step.server, email, password)} /> : null}
      {step.name === "checking" ? <Working>Comparing this device with your account. Nothing changes yet.</Working> : null}
      {step.name === "switching" ? <Working>Preparing your data. Keep the app open; it restarts when done.</Working> : null}
      {step.name === "preview" ? (
        <Preview target={step.target} preview={step.preview} winner={winner} onWinner={setWinner} onCancel={close} onConfirm={() => void apply(step.target, step.preview)} />
      ) : null}
      {step.name === "failed" ? (
        <>
          <DialogDescription>
            {step.doing === "check" ? "Couldn't check your account." : "Couldn't move your data."} Everything on this device is as it was.
          </DialogDescription>
          <p role="alert" className="rounded-2xl bg-muted px-4 py-3 text-sm">{step.reason}</p>
          <Buttons>
            <Button variant="ghost" onClick={step.doing === "check" ? () => setStep({ name: "server" }) : close}>{step.doing === "check" ? "Check server" : "Close"}</Button>
            <Button onClick={step.retry}>Try again</Button>
          </Buttons>
        </>
      ) : null}
    </DialogContent>
  );
}

function reasonFor(error: unknown): string {
  if (!navigator.onLine) return "This device is offline. Connect to the internet and try again.";
  const message = (error as { message?: string } | null)?.message ?? String(error);
  if (!message.trim()) return "The server gave no reason. Wait a moment and try again.";
  if (/could not find the table|schema cache/i.test(message)) return "This Supabase project doesn't have Dash's tables yet. Follow the setup guide, then try again.";
  if (/invalid api key/i.test(message)) return "Supabase refused the publishable key. Check that you copied all of it.";
  return /failed to fetch|network/i.test(message) ? "Couldn't reach the server. Check your connection and try again." : message;
}

function SignIn({ server, error, onSubmit, onChangeServer }: { server: ServerConfig; error?: string; onSubmit: (email: string, password: string) => Promise<void>; onChangeServer: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    await onSubmit(email, password);
    setBusy(false);
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3">
      <DialogDescription>Sign in with the user you added in Supabase. You&apos;ll see what happens to your data before anything changes.</DialogDescription>
      <div className="flex items-center gap-2 rounded-2xl bg-muted py-1 pr-1 pl-4 text-sm">
        <span className="min-w-0 flex-1 truncate">{new URL(server.supabaseUrl).host}</span>
        <Button type="button" variant="ghost" onClick={onChangeServer}>Change</Button>
      </div>
      <Input type="email" required autoComplete="email" aria-label="Email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <Input type="password" required autoComplete="current-password" aria-label="Password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
      {error ? <p role="alert" className="px-1 text-sm text-destructive">{error}</p> : null}
      <Buttons>
        <Button type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in and check"}</Button>
      </Buttons>
    </form>
  );
}

function Preview({ target, preview, winner, onWinner, onCancel, onConfirm }: { target: SyncTarget; preview: SwitchPreview; winner: Winner; onWinner: (winner: Winner) => void; onCancel: () => void; onConfirm: () => void }) {
  const { email } = target.account;
  if (preview.kind === "same") {
    const waiting = `${preview.waiting} ${preview.waiting === 1 ? "change" : "changes"}`;
    return (
      <>
        <Finding>
          {preview.redownload
            ? `No issues. ${preview.waiting > 0 ? `${waiting} made here will upload first. Then your` : "Your"} data downloads again through the new PowerSync address, so the app looks empty until that is done.`
            : target.current
              ? "No issues. The new details work, and your data stays as it is."
              : `No issues. This device already belongs to ${email}. ${preview.waiting > 0 ? "Changes made here since the last sync will upload. If you edited the same item elsewhere, this device's edit wins." : "It will pick up where it left off."}`}
        </Finding>
        <Confirm label={target.current ? "Save" : "Turn on sync"} onCancel={onCancel} onConfirm={onConfirm} />
      </>
    );
  }

  const { leaving } = preview;
  const confirm = <Confirm label={leaving ? "Move and sync" : "Turn on sync"} onCancel={onCancel} onConfirm={onConfirm} />;
  if (leaving) return <><LeavingNote leaving={leaving} /><Merge preview={preview} email={email} winner={winner} onWinner={onWinner} />{confirm}</>;
  return <><Merge preview={preview} email={email} winner={winner} onWinner={onWinner} />{confirm}</>;
}

function LeavingNote({ leaving }: { leaving: Leaving }) {
  const { waiting, filesLeft, incomplete } = leaving;
  return (
    <Finding tone="warn">
      This device stops syncing with its current account, which keeps its copy.
      {waiting > 0 ? ` ${waiting} ${waiting === 1 ? "change" : "changes"} made here never reached it, and will go to the new account only.` : ""}
      {filesLeft > 0 ? ` ${filesLeft} ${filesLeft === 1 ? "file stays" : "files stay"} there.` : ""}
      {incomplete ? " It never finished downloading here, so only part of it will move." : ""}
    </Finding>
  );
}

function Merge({ preview, email, winner, onWinner }: { preview: Extract<SwitchPreview, { kind: "merge" }>; email: string; winner: Winner; onWinner: (winner: Winner) => void }) {
  const { summary, accountTotal } = preview;
  const uploads = describeUploads(summary);
  if (summary.onDevice === 0 || accountTotal === 0) {
    return (
        <Finding>
          {summary.onDevice === 0 && accountTotal === 0
            ? "No issues. Both sides are empty, so there is nothing to combine."
            : summary.onDevice === 0
              ? "No issues. This device is empty, so your account's data will download."
              : `No issues. Your account is empty, so everything here will upload: ${uploads}.`}
        </Finding>
    );
  }

  const lines = describeMerge(summary);
  const { ratings, hours, items } = summary.conflicts;
  return (
    <>
      <DialogDescription>Both this device and {email} have data, so they will be combined.</DialogDescription>
      <div className="flex flex-col gap-4">
        <Finding>{uploads ? `Will upload: ${uploads}.` : "Nothing new to upload; your account has all of it."} Your account&apos;s data will download.</Finding>
        {lines.length > 0 ? (
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm">
            {lines.map((line) => <li key={line}>{line}</li>)}
          </ul>
        ) : null}
        {ratings + hours + items > 0 ? (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm">
              {[ratings ? `${ratings} ${ratings === 1 ? "day has" : "days have"} a different mood` : "", hours ? `${hours} ${hours === 1 ? "hour has" : "hours have"} a different activity` : "", items ? `${items} ${items === 1 ? "item differs" : "items differ"}` : ""].filter(Boolean).join(", ")}.
              {" "}Only one can stay, and the other is lost. Which do you want?
            </legend>
            {(["account", "device"] as const).map((value) => (
              <label key={value} className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl border-2 px-4 text-sm", winner === value ? "border-app" : "border-border")}>
                <input type="radio" name="winner" checked={winner === value} onChange={() => onWinner(value)} className="accent-app" />
                {value === "account" ? "Keep the account's" : "Keep this device's"}
              </label>
            ))}
          </fieldset>
        ) : null}
      </div>
    </>
  );
}

function Finding({ tone = "good", children }: { tone?: "good" | "warn"; children: ReactNode }) {
  const Icon = tone === "good" ? Check : TriangleAlert;
  return (
    <div className="flex gap-3 rounded-2xl bg-muted px-4 py-3 text-sm">
      <Icon className={cn("mt-0.5 size-4 shrink-0", tone === "good" ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400")} aria-hidden />
      <p>{children}</p>
    </div>
  );
}

function Confirm({ label, onCancel, onConfirm }: { label: string; onCancel: () => void; onConfirm: () => void }) {
  return (
    <>
      <p className="text-[13px] text-muted-foreground">
        If the connection drops, your data stays here and uploads later. Anything the account refuses is kept and listed in Settings.
      </p>
      <Buttons>
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button onClick={onConfirm}>{label}</Button>
      </Buttons>
    </>
  );
}

export function Working({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="flex items-center gap-3 py-4">
      <Loader2 className="size-5 shrink-0 animate-spin text-app" aria-hidden />
      <DialogDescription>{children}</DialogDescription>
    </div>
  );
}

export function Buttons({ children }: { children: ReactNode }) {
  return <div className="flex justify-end gap-2">{children}</div>;
}
