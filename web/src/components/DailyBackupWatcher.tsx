"use client";

import { useEffect } from "react";

import { useToast } from "@/components/toast/ToastProvider";
import { watchDailyBackup } from "@/lib/backup/daily";
import { IS_ANDROID_BUILD } from "@/lib/shared/storage-mode";

/** Runs the daily backup while Dash is open, and says so when one fails. Renders nothing. */
export function DailyBackupWatcher() {
  const { toast } = useToast();
  useEffect(() => {
    if (!IS_ANDROID_BUILD) return;
    return watchDailyBackup(() => toast({ message: "Today's backup failed. See Settings.", kind: "failed" }));
  }, [toast]);
  return null;
}
