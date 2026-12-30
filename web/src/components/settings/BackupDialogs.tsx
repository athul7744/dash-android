"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { discardBackupFiles, makeBackup, openBackup, restoreBackup, type OpenedBackup } from "@/lib/backup/backup";
import { describeRows } from "@/lib/backup/format";
import { readDeviceRows } from "@/lib/cloud-switch/switch";
import { db } from "@/lib/powersync/db";
import { logger } from "@/lib/shared/logger";

import { restart, Working } from "./CloudSwitchDialog";

const messageOf = (error: unknown) => (error as { message?: string } | null)?.message || "Something went wrong. Try again.";
export const formatWhen = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

type BackupStep = { name: "ask" } | { name: "working"; text: string } | { name: "saved"; missing: number } | { name: "failed"; reason: string };

/** Saves everything to one file, on the phone, in Drive, or anywhere else Android offers. */
export function BackupDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return <Dialog open={open} onOpenChange={onOpenChange}>{open ? <MakeBackup close={() => onOpenChange(false)} /> : null}</Dialog>;
}

function MakeBackup({ close }: { close: () => void }) {
  const [step, setStep] = useState<BackupStep>({ name: "ask" });

  const start = async () => {
    setStep({ name: "working", text: "Collecting your data." });
    try {
      const { saved, missing } = await makeBackup((text) => setStep({ name: "working", text }));
      setStep(saved ? { name: "saved", missing } : { name: "ask" });
    } catch (error) {
      logger.error("Backup failed:", error);
      setStep({ name: "failed", reason: messageOf(error) });
    }
  };

  return (
    <DialogContent className="sm:max-w-md" showCloseButton={step.name !== "working"}>
      <DialogTitle>{step.name === "saved" ? "Backup saved" : step.name === "failed" ? "No backup was made" : "Back up now"}</DialogTitle>
      {step.name === "ask" ? (
        <>
          <DialogDescription>
            Saves all your data and files in one zip. Android asks where to put it: the menu at the top left lists this phone, Drive and other places. Anyone who can open the file can read it.
          </DialogDescription>
          <DialogFooter>
            <Button variant="outline" onClick={close}>Cancel</Button>
            <Button onClick={() => void start()}>Choose where</Button>
          </DialogFooter>
        </>
      ) : null}
      {step.name === "working" ? <Working>{step.text}</Working> : null}
      {step.name === "saved" ? (
        <>
          <DialogDescription>
            If you chose Drive, it uploads in the background, so keep the phone online for a while.
            {step.missing > 0 ? ` ${step.missing} ${step.missing === 1 ? "file isn't" : "files aren't"} on this device and couldn't download, so the backup has only the name.` : ""}
          </DialogDescription>
          <DialogFooter><Button onClick={close}>Done</Button></DialogFooter>
        </>
      ) : null}
      {step.name === "failed" ? <Failed reason={step.reason} close={close} retry={() => void start()} /> : null}
    </DialogContent>
  );
}

type RestoreStep =
  | { name: "ask" }
  | { name: "working"; text: string }
  | { name: "preview"; backup: OpenedBackup; here: string }
  | { name: "failed"; reason: string };

/** Puts a backup in place of what is on this device, after showing both. */
export function RestoreDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return <Dialog open={open} onOpenChange={onOpenChange}>{open ? <Restore close={() => onOpenChange(false)} /> : null}</Dialog>;
}

function Restore({ close }: { close: () => void }) {
  const [step, setStep] = useState<RestoreStep>({ name: "ask" });
  const restored = useRef(false);

  // An unpacked backup is a second copy of everything, so it goes when the dialog does.
  useEffect(() => () => {
    if (!restored.current) void discardBackupFiles();
  }, []);

  const choose = async () => {
    setStep({ name: "working", text: "Opening the backup. One in Drive downloads first." });
    try {
      const backup = await openBackup();
      if (!backup) return setStep({ name: "ask" });
      setStep({ name: "preview", backup, here: describeRows(await readDeviceRows(db)) });
    } catch (error) {
      logger.error("Opening the backup failed:", error);
      setStep({ name: "failed", reason: messageOf(error) });
    }
  };

  const apply = async (backup: OpenedBackup) => {
    try {
      setStep({ name: "working", text: "Restoring your data." });
      await restoreBackup(backup, (text) => setStep({ name: "working", text }));
      restored.current = true;
      await discardBackupFiles();
      restart();
    } catch (error) {
      logger.error("Restoring failed:", error);
      setStep({ name: "failed", reason: messageOf(error) });
    }
  };

  const without = step.name === "preview" ? step.backup.rows.attachments.length - step.backup.files.length : 0;
  return (
    <DialogContent className="sm:max-w-md" showCloseButton={step.name !== "working"}>
      <DialogTitle>{step.name === "preview" ? "Restore this backup" : step.name === "failed" ? "Nothing was changed" : "Restore a backup"}</DialogTitle>
      {step.name === "ask" ? (
        <>
          <DialogDescription>Choose a Dash backup from Drive or this device. You&apos;ll see what is in it before anything changes.</DialogDescription>
          <DialogFooter>
            <Button variant="outline" onClick={close}>Cancel</Button>
            <Button onClick={() => void choose()}>Choose a backup</Button>
          </DialogFooter>
        </>
      ) : null}
      {step.name === "working" ? <Working>{step.text}</Working> : null}
      {step.name === "preview" ? (
        <>
          <DialogDescription>Made {formatWhen(step.backup.createdAt)}.</DialogDescription>
          <dl className="flex flex-col gap-3 rounded-2xl bg-muted px-4 py-3 text-sm">
            <Side label="In the backup">{describeRows(step.backup.rows)}</Side>
            <Side label="On this device now, will be deleted">{step.here}</Side>
          </dl>
          {without > 0 ? <p className="text-sm">{without} {without === 1 ? "file isn't" : "files aren't"} in the backup and won&apos;t open.</p> : null}
          {step.here !== "nothing" ? <p className="text-[13px] text-muted-foreground">You can&apos;t undo this. To keep what is here now, cancel and back it up first.</p> : null}
          <DialogFooter>
            <Button variant="outline" onClick={close}>Cancel</Button>
            <Button className={step.here === "nothing" ? "" : "bg-red-600 text-white hover:bg-red-700"} onClick={() => void apply(step.backup)}>{step.here === "nothing" ? "Restore" : "Replace and restore"}</Button>
          </DialogFooter>
        </>
      ) : null}
      {step.name === "failed" ? <Failed reason={step.reason} close={close} retry={() => void choose()} /> : null}
    </DialogContent>
  );
}

function Side({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt className="text-[13px] text-muted-foreground">{label}</dt><dd className="first-letter:uppercase">{children}</dd></div>;
}

function Failed({ reason, close, retry }: { reason: string; close: () => void; retry: () => void }) {
  return (
    <>
      <DialogDescription role="alert">{reason}</DialogDescription>
      <DialogFooter>
        <Button variant="outline" onClick={close}>Close</Button>
        <Button onClick={retry}>Try again</Button>
      </DialogFooter>
    </>
  );
}
