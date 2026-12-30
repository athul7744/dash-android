"use client";

import { useEffect } from "react";

import { useToast } from "@/components/toast/ToastProvider";
import { runDailyBackup } from "@/lib/backup/daily";
import { onBackgroundPage } from "@/lib/shared/background-page";
import { IS_ANDROID_BUILD } from "@/lib/shared/storage-mode";

/** Opening the app comes first. */
const START_DELAY_MS = 10_000;
const CHECK_EVERY_MS = 5 * 60_000;

/** Runs the daily backup whenever it is due while Dash is open, and says so when one fails. Renders nothing. */
export function DailyBackupWatcher() {
  const { toast } = useToast();
  useEffect(() => {
    // With no screen, `runBackgroundWork` does it, after its sync.
    if (!IS_ANDROID_BUILD || onBackgroundPage()) return;
    const check = () => {
      if (document.visibilityState === "visible") void runDailyBackup(() => toast({ message: "Today's backup failed. See Settings.", kind: "failed" }));
    };
    const first = setTimeout(check, START_DELAY_MS);
    const repeat = setInterval(check, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(first);
      clearInterval(repeat);
      document.removeEventListener("visibilitychange", check);
    };
  }, [toast]);
  return null;
}
