"use client";

import { useEffect, useState } from "react";

import { useToast } from "@/components/toast/ToastProvider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { changePassword, createKey, hasKeys, unlockKeys, WrongPasswordError } from "@/lib/encryption/keys";
import { openSession, sessionKeys } from "@/lib/encryption/session";
import { flushAllBlockDocumentPersisters } from "@/lib/notes/editor/block-persister";
import { NOTE_KEYS } from "@/lib/notes/locked/content";
import { lockNote, LockProblem, removeLock } from "@/lib/notes/locked/lock";
import { flushLockedNotes, type LockedNote } from "@/lib/notes/locked/open-note";
import { ServerOutdatedError } from "@/lib/powersync/server-tables";
import { logger as log } from "@/lib/shared/logger";

export type LockTask = "lock" | "remove" | "password" | "other";

const PASSWORD_MIN = 8;

const TITLES: Record<LockTask, string> = { lock: "Lock this note", remove: "Remove the lock", password: "Change password", other: "Enter the other password" };
const BUTTONS: Record<LockTask, [string, string]> = {
  lock: ["Lock note", "Locking…"],
  remove: ["Remove lock", "Removing…"],
  password: ["Change password", "Changing…"],
  other: ["Unlock", "Unlocking…"],
};

/** Locks a note, takes its lock off, or changes the password all locked notes share. */
export function LockDialog({ task, pageId, note, onClose }: { task: LockTask | null; pageId: string; note: LockedNote | null; onClose: () => void }) {
  // What it shows outlives `task` until it has closed.
  const [shown, setShown] = useState(task);
  if (task && task !== shown) setShown(task);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={task !== null}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      onOpenChangeComplete={(open) => {
        if (!open) setShown(null);
      }}
    >
      <DialogContent data-app="notes" className="sm:max-w-md">
        {shown ? <LockForm task={shown} pageId={pageId} note={note} busy={busy} setBusy={setBusy} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function LockForm({ task, pageId, note, busy, setBusy, onClose }: { task: LockTask; pageId: string; note: LockedNote | null; busy: boolean; setBusy: (busy: boolean) => void; onClose: () => void }) {
  const { toast } = useToast();
  const [isFirst, setIsFirst] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let left = false;
    void hasKeys(NOTE_KEYS).then((has) => !left && setIsFirst(!has));
    return () => {
      left = true;
    };
  }, []);

  const asksOld = task === "password" || task === "other" || (task === "lock" && isFirst === false);
  const asksNew = task === "password" || (task === "lock" && isFirst === true);

  const run = async () => {
    if (busy || isFirst === null) return;
    if (asksNew && next.length < PASSWORD_MIN) return setError(`Use at least ${PASSWORD_MIN} characters.`);
    if (asksNew && next !== again) return setError("The two new passwords differ.");
    setBusy(true);
    setError(null);
    try {
      if (task === "password") {
        await changePassword(NOTE_KEYS, password, next);
        toast({ message: "Password changed" });
      } else if (task === "other") {
        const found = await unlockKeys(NOTE_KEYS, password);
        // New keys open the note afresh, so what was typed is saved first.
        await flushAllBlockDocumentPersisters();
        await flushLockedNotes();
        openSession(NOTE_KEYS, new Map([...(sessionKeys(NOTE_KEYS) ?? []), ...found]));
      } else if (task === "remove") {
        if (note) await removeLock(note);
        toast({ message: "Lock removed" });
      } else {
        const key = isFirst ? await createKey(NOTE_KEYS, next) : firstOf(await unlockKeys(NOTE_KEYS, password));
        // A failure from here on must not ask for a first password again.
        setIsFirst(false);
        setPassword(isFirst ? next : password);
        const isClean = await lockNote(pageId, key);
        toast(isClean ? { message: "Note locked" } : { message: "Note locked, but old text may still be in this device's database file.", kind: "failed" });
      }
      onClose();
    } catch (reason) {
      if (reason instanceof WrongPasswordError) setError("That password doesn't open your locked notes.");
      else if (reason instanceof LockProblem || reason instanceof ServerOutdatedError) setError(reason.message);
      else {
        log.error("A lock couldn't be changed", reason);
        setError("That didn't work, and nothing changed. Try again.");
      }
    } finally {
      setBusy(false);
    }
  };

  const field = (label: string, value: string, set: (value: string) => void, isNew: boolean, autoFocus = false) => (
    <Input
      type="password"
      autoComplete={isNew ? "new-password" : "off"}
      aria-label={label}
      placeholder={label}
      autoFocus={autoFocus}
      disabled={busy}
      value={value}
      onChange={(event) => {
        set(event.target.value);
        setError(null);
      }}
    />
  );

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void run();
      }}
    >
      <DialogTitle className="font-heading text-[27px] leading-tight font-bold">{TITLES[task]}</DialogTitle>
      <DialogDescription className="text-[15px] leading-normal text-muted-foreground">
        {task === "lock"
          ? "Its text, summary, properties, pictures and files are encrypted. The title, icon, tags, folder and dates stay readable."
          : task === "remove"
            ? "Its text goes back to being stored as it is, like your other notes."
            : task === "other"
              ? "Another device locked part of this note with it."
              : "The new password opens all your locked notes."}
      </DialogDescription>
      {task === "lock" ? (
        <ul className="list-disc space-y-1.5 pl-5 text-[15px] leading-normal">
          <li className="font-semibold">Dash can&apos;t recover this password. Forget it, and what is in your locked notes is lost.</li>
          <li className="text-muted-foreground">Copies made before now keep the old text: Dash backups, and Supabase&apos;s own.</li>
        </ul>
      ) : null}
      {asksOld ? field(task === "password" ? "Current password" : task === "other" ? "Other password" : "Password of your locked notes", password, setPassword, false, true) : null}
      {asksNew ? field("New password", next, setNext, true, !asksOld) : null}
      {asksNew ? field("New password again", again, setAgain, true) : null}
      {error ? <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p> : null}
      <Button
        type="submit"
        disabled={busy || isFirst === null || (asksOld && !password) || (asksNew && (!next || !again))}
        className="h-[50px] bg-foreground font-heading text-base font-bold text-background hover:bg-foreground/85 sm:h-10 sm:text-sm"
      >
        {BUTTONS[task][busy ? 1 : 0]}
      </Button>
    </form>
  );
}

function firstOf(keys: ReadonlyMap<string, CryptoKey>) {
  const [id, key] = keys.entries().next().value!;
  return { id, key };
}
