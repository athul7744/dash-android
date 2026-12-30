"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@powersync/react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { bringFilesHere, switchToOffline } from "@/lib/cloud-switch/switch";
import { logger } from "@/lib/shared/logger";
import { missingFiles } from "@/lib/storage/attachment-sync";

import { restart, Working } from "./CloudSwitchDialog";

type Step = { name: "ask" } | { name: "files"; done: number; total: number } | { name: "missing"; failed: number } | { name: "stopping" } | { name: "failed" };

/** Turns sync off: fetches files that are only in the cloud, then keeps everything here. */
export function StopSyncDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? <StopSync close={() => onOpenChange(false)} /> : null}
    </Dialog>
  );
}

function StopSync({ close }: { close: () => void }) {
  const [step, setStep] = useState<Step>({ name: "ask" });
  const [files, setFiles] = useState<number | null>(null);
  const { data: queue = [] } = useQuery<{ n: number }>("SELECT count(*) AS n FROM ps_crud");
  const waiting = queue[0]?.n ?? 0;

  useEffect(() => {
    let active = true;
    missingFiles()
      .then((missing) => active && setFiles(missing.length))
      .catch((error) => logger.error("Counting files failed:", error));
    return () => {
      active = false;
    };
  }, []);

  const stop = async () => {
    setStep({ name: "stopping" });
    try {
      await switchToOffline();
      restart();
    } catch (error) {
      logger.error("Turning sync off failed:", error);
      setStep({ name: "failed" });
    }
  };

  const start = async () => {
    setStep({ name: "files", done: 0, total: files ?? 0 });
    try {
      const failed = await bringFilesHere((done, total) => setStep({ name: "files", done, total }));
      if (failed > 0) return setStep({ name: "missing", failed });
    } catch (error) {
      logger.error("Fetching files failed:", error);
      return setStep({ name: "failed" });
    }
    await stop();
  };

  const busy = step.name === "files" || step.name === "stopping";
  return (
    <DialogContent className="sm:max-w-md" showCloseButton={!busy}>
      <DialogTitle>Turn off cloud sync</DialogTitle>
      {step.name === "ask" ? (
        <>
          <DialogDescription>Everything stays on this device, and your account keeps its copy. New changes stay here only.</DialogDescription>
          {waiting > 0 || files ? (
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm">
              {waiting > 0 ? <li>{waiting} {waiting === 1 ? "change hasn't" : "changes haven't"} uploaded yet. They stay here, and upload if you turn sync on again.</li> : null}
              {files ? <li>{files} {files === 1 ? "file is" : "files are"} only in your account and will download first.</li> : null}
            </ul>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={close}>Cancel</Button>
            <Button onClick={() => void start()}>Turn off sync</Button>
          </DialogFooter>
        </>
      ) : null}
      {step.name === "files" ? <Working>{step.total > 0 ? `Downloading file ${Math.min(step.done + 1, step.total)} of ${step.total}.` : "Checking files."}</Working> : null}
      {step.name === "stopping" ? <Working>Turning sync off. The app restarts when done.</Working> : null}
      {step.name === "missing" ? (
        <>
          <DialogDescription>
            {step.failed} {step.failed === 1 ? "file" : "files"} couldn&apos;t download. They stay in your account, but this device won&apos;t show them while sync is off.
          </DialogDescription>
          <DialogFooter>
            <Button variant="outline" onClick={() => void stop()}>Turn off anyway</Button>
            <Button onClick={() => void start()}>Try again</Button>
          </DialogFooter>
        </>
      ) : null}
      {step.name === "failed" ? (
        <>
          <DialogDescription role="alert">Couldn&apos;t turn sync off. Your data is as it was.</DialogDescription>
          <DialogFooter><Button onClick={restart}>Restart Dash</Button></DialogFooter>
        </>
      ) : null}
    </DialogContent>
  );
}
