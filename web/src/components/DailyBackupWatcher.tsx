"use client";

import { useEffect } from "react";

import { useToast } from "@/components/toast/ToastProvider";
import { watchDailyBackup } from "@/lib/backup/daily";
import { onBackgroundPage } from "@/lib/shared/background-page";
import { IS_ANDROID_BUILD } from "@/lib/shared/storage-mode";

/** Runs the daily backup while Dash is open, and says so when one fails. Renders nothing. */
export function DailyBackupWatcher() {
  const { toast } = useToast();
  useEffect(() => {
    // With no screen, `runBackgroundWork` does it, after its sync.
    if (!IS_ANDROID_BUILD || onBackgroundPage()) return;
    return watchDailyBackup(() => toast({ message: "Today's backup failed. See Settings.", kind: "failed" }));
  }, [toast]);
  return null;
}
