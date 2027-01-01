"use client";

import { useState, useSyncExternalStore } from "react";
import { CalendarSync, HardDriveDownload, HardDriveUpload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { useStorageMode } from "@/hooks/use-storage-mode";
import { lastBackup } from "@/lib/backup/backup";
import { chooseDailyPlace, onDailyBackupChange, parseDaily, retryDailyBackup, stopDailyBackup, storedDaily, type DailyBackup } from "@/lib/backup/daily";
import { logger } from "@/lib/shared/logger";

import { BackupDialog, formatWhen, RestoreDialog } from "./BackupDialogs";
import { Working } from "./CloudSwitchDialog";
import { RowAction, Rows, SettingsSection } from "./rows";

const useDaily = () => parseDaily(useSyncExternalStore(onDailyBackupChange, storedDaily, () => null));

function dailyHint(daily: DailyBackup | null): string {
  if (!daily) return "Off. Saves a copy each day.";
  if (daily.failure) return `The last try failed, ${formatWhen(daily.failure.at)}.`;
  return daily.savedAt ? `On ${daily.place}. Last saved ${formatWhen(daily.savedAt)}.` : `On ${daily.place}. Nothing saved yet.`;
}

/** How the daily backup stands, in the Settings menu. */
export const useBackupHint = () => {
  const daily = useDaily();
  return daily ? `Daily. ${dailyHint(daily)}` : "Daily backup is off.";
};

/** Android only: copies of everything, made by hand or once a day, and the way back. */
export function BackupSection() {
  const mode = useStorageMode();
  const daily = useDaily();
  const [open, setOpen] = useState<"now" | "daily" | "restore" | null>(null);
  const [backedUp, setBackedUp] = useState(lastBackup);
  const toggle = (name: "now" | "daily" | "restore") => (isOpen: boolean) => {
    setOpen(isOpen ? name : null);
    setBackedUp(lastBackup());
  };

  return (
    <SettingsSection>
      <Rows>
        <RowAction icon={HardDriveUpload} label="Back up now" hint={backedUp ? `Last one ${formatWhen(backedUp)}.` : "To this phone, Drive or another place."} onClick={() => setOpen("now")} />
        <RowAction icon={CalendarSync} label="Daily backup" hint={dailyHint(daily)} onClick={() => setOpen("daily")} />
        <RowAction icon={HardDriveDownload} label="Restore a backup" hint={mode === "cloud" ? "Turn off cloud sync first." : "Replaces everything on this device."} disabled={mode === "cloud"} onClick={() => setOpen("restore")} />
      </Rows>
      <BackupDialog open={open === "now"} onOpenChange={toggle("now")} />
      <DailyDialog open={open === "daily"} onOpenChange={toggle("daily")} />
      <RestoreDialog open={open === "restore"} onOpenChange={toggle("restore")} />
    </SettingsSection>
  );
}

export function DailyDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return <Dialog open={open} onOpenChange={onOpenChange}>{open ? <Daily close={() => onOpenChange(false)} /> : null}</Dialog>;
}

function Daily({ close }: { close: () => void }) {
  const daily = useDaily();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (failure) {
      logger.error("Setting up the daily backup failed:", failure);
      setError((failure as { message?: string } | null)?.message || "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const choose = () => void run(chooseDailyPlace);

  return (
    <DialogContent className="sm:max-w-md" showCloseButton={!busy}>
      <DialogTitle>Daily backup</DialogTitle>
      {busy ? <Working>Saving a backup. Keep the app open.</Working> : (
        <>
          <DialogDescription>
            {daily
              ? `Saves to one file on ${daily.place}, once a day, even while Dash is closed. ${daily.savedAt ? `Last saved ${formatWhen(daily.savedAt)}.` : "Nothing is saved yet."}`
              : "Saves everything to one file, once a day, even while Dash is closed. Choose where it goes: this phone, Drive or another place. Each backup replaces the last."}
          </DialogDescription>
          {daily?.missing ? <p className="text-sm">{daily.missing} {daily.missing === 1 ? "file isn't" : "files aren't"} on this device and couldn&apos;t download, so the backup lacks {daily.missing === 1 ? "it" : "them"}.</p> : null}
          {daily?.failure || error ? <p role="alert" className="rounded-2xl bg-muted px-4 py-3 text-sm">{error || daily?.failure?.reason}</p> : null}
          {!daily ? <p className="text-[13px] text-muted-foreground">If you lose the phone, a backup kept on it is lost too. Drive is safer.</p> : null}
          <DialogFooter>
            {daily ? (
              <>
                <Button variant="outline" onClick={() => void run(stopDailyBackup)}>Turn off</Button>
                <Button variant={daily.failure ? "outline" : "default"} onClick={choose}>Change place</Button>
                {daily.failure ? <Button onClick={() => void run(retryDailyBackup)}>Try again</Button> : null}
              </>
            ) : (
              <>
                <Button variant="outline" onClick={close}>Cancel</Button>
                <Button onClick={choose}>Choose where</Button>
              </>
            )}
          </DialogFooter>
        </>
      )}
    </DialogContent>
  );
}
