import { onDailyBackupChange, runDailyBackup, storedDaily } from "@/lib/backup/daily";
import { materializeDueEvents } from "@/lib/events/materialize";
import { connectCloud, db, reconnectCloud } from "@/lib/powersync/db";
import { onBackgroundPage } from "@/lib/shared/background-page";
import { flushAllUpdates } from "@/lib/shared/debounced-update";
import { logger } from "@/lib/shared/logger";
import { IS_ANDROID_BUILD, storageMode } from "@/lib/shared/storage-mode";
import { applyWidgetActions, DashWidget } from "@/lib/shared/widget";
import { syncAttachmentsAfterSync } from "@/lib/storage/attachment-sync";

/**
 * What must not wait until Dash is opened. `Background.kt` loads `/background` with
 * no screen and sends "work"; if Dash is already running behind another app, its
 * own page gets the event instead. Android only.
 */

const SYNC_LIMIT_MS = 60_000;

/** Waits until nothing is left to upload and, if asked, a download has finished since. False when time is up. */
async function synced(until: number, since?: number): Promise<boolean> {
  while (Date.now() < until) {
    const status = db.currentStatus;
    const fresh = since === undefined || (status?.lastSyncedAt?.getTime() ?? 0) >= since;
    if (status?.connected && fresh && (await db.getUploadQueueStats()).count === 0) return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

export async function runBackgroundWork(): Promise<void> {
  // On screen, Dash does all this by itself; with a dialog open, a switch or a restore may be under way.
  if (document.visibilityState === "visible" && !onBackgroundPage()) return;
  if (document.querySelector('[role="dialog"]')) return;

  await applyWidgetActions();
  const until = Date.now() + SYNC_LIMIT_MS;
  let online = false;
  if (storageMode() === "cloud") {
    // PowerSync keeps whole seconds.
    const since = Math.floor(Date.now() / 1000) * 1000;
    // Android cuts the connection of an app it has frozen, and the page doesn't notice.
    await (onBackgroundPage() ? connectCloud() : reconnectCloud());
    online = (db.connected || Boolean(db.currentStatus?.connecting)) && (await synced(until, since));
  }
  // After the download: another device may have made or finished these tasks.
  await materializeDueEvents();
  await flushAllUpdates();
  if (online) {
    await syncAttachmentsAfterSync();
    await synced(until);
  }
  await runDailyBackup();
}

export function startBackground(): void {
  if (!IS_ANDROID_BUILD) return;
  const plan = () => void DashWidget.plan({ sync: storageMode() === "cloud", backup: storedDaily() !== null }).catch((e) => logger.warn("Planning background work failed", e));
  // A change of storage mode reloads the page, which comes back here.
  plan();
  onDailyBackupChange(plan);
  void DashWidget.addListener("work", () => {
    void runBackgroundWork()
      .catch((error) => logger.error("Background work failed", error))
      .finally(() => DashWidget.worked());
  });
}
