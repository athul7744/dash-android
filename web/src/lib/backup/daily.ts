import { format } from "date-fns";

import { SYNCED_TABLES } from "@/lib/cloud-switch/merge-plan";
import { db } from "@/lib/powersync/db";
import { logger } from "@/lib/shared/logger";
import { storageMode } from "@/lib/shared/storage-mode";

import { buildBackup, inTurn, isRestoreOpen } from "./backup";
import { BackupFiles } from "./native";

/**
 * A backup once a day into one file the user chose, each replacing the last.
 *
 * It runs when Dash is in use, or without a screen while it is closed
 * (`lib/shared/background.ts`). One
 * file and not a folder of dated ones, because Drive lets no app write to a
 * folder without a Google sign-in.
 */
export interface DailyBackup {
  uri: string;
  /** "this phone", "Drive", … */
  place: string;
  /** The last one that worked. */
  savedAt?: string;
  /** Files the last one lacks. */
  missing?: number;
  /** Set when the last try failed. */
  failure?: { at: string; reason: string; told?: boolean };
}

const KEY = "daily-backup";
const RETRY_AFTER_MS = 60 * 60_000;

const listeners = new Set<() => void>();
export function onDailyBackupChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The setting as stored, which is stable between changes; parse it with `parseDaily`. */
export const storedDaily = () => window.localStorage.getItem(KEY);
export const parseDaily = (stored: string | null): DailyBackup | null => (stored ? (JSON.parse(stored) as DailyBackup) : null);

function store(daily: DailyBackup | null): void {
  if (daily) window.localStorage.setItem(KEY, JSON.stringify(daily));
  else window.localStorage.removeItem(KEY);
  for (const listener of listeners) listener();
}

const day = (when: Date | string) => format(new Date(when), "yyyy-MM-dd");

/** Saves today's backup if it is due. Never throws: a failure is kept for Settings, and told once a day, by a call that can tell. */
export async function runDailyBackup(onFailure?: () => void): Promise<void> {
  // A restore waiting for an answer has its own files in the cache.
  if (isRestoreOpen()) return;
  await inTurn(async () => {
    const daily = parseDaily(storedDaily());
    const now = new Date();
    if (!daily || isRestoreOpen()) return;
    // Due once a day, and again an hour after a try that failed.
    if (daily.savedAt && day(daily.savedAt) === day(now)) return;
    if (daily.failure && now.getTime() - Date.parse(daily.failure.at) <= RETRY_AFTER_MS) return;
    const { uri } = daily;
    try {
      // What is here may be known to be less than the last backup holds, which this one would replace.
      if (storageMode() === "cloud" && !db.currentStatus?.hasSynced) return;
      const [{ some }] = await db.getAll<{ some: number }>(`SELECT ${SYNCED_TABLES.map((table) => `EXISTS (SELECT 1 FROM ${table})`).join(" OR ")} AS some`);
      if (!some) return;
      await buildBackup(() => {}, async ({ createdAt, missing }) => {
        // Offline, a file may only look missing. Keep the fuller backup and try again later.
        if (missing > 0 && !navigator.onLine) return;
        await BackupFiles.saveTo({ uri });
        // Turned off or moved meanwhile: that answer stays.
        const stored = parseDaily(storedDaily());
        if (stored?.uri === uri) store({ uri, place: stored.place, savedAt: createdAt, missing });
      });
    } catch (error) {
      logger.error("Daily backup failed:", error);
      const reason = (error as { message?: string } | null)?.message || "Something went wrong.";
      const toldToday = daily.failure?.told && day(daily.failure.at) === day(now);
      if (parseDaily(storedDaily())?.uri !== daily.uri) return;
      store({ ...daily, failure: { at: now.toISOString(), reason, told: Boolean(toldToday || onFailure) } });
      if (!toldToday) onFailure?.();
    }
  });
}

/** Asks for the file and saves the first backup to it. False when the user backed out. */
export async function chooseDailyPlace(): Promise<boolean> {
  const { uri, place } = await BackupFiles.choosePlace({ fileName: "Dash daily backup.zip" });
  if (!uri) return false;
  const old = parseDaily(storedDaily());
  store({ uri, place: place ?? "another app" });
  if (old && old.uri !== uri) await forget(old.uri);
  await runDailyBackup();
  return true;
}

/** The file stays where it is. */
export async function stopDailyBackup(): Promise<void> {
  const old = parseDaily(storedDaily());
  store(null);
  if (old) await forget(old.uri);
}

/** Tries again at once after a failure. */
export async function retryDailyBackup(): Promise<void> {
  const daily = parseDaily(storedDaily());
  if (!daily) return;
  store({ ...daily, failure: undefined });
  await runDailyBackup();
}

const forget = (uri: string) => BackupFiles.forgetPlace({ uri }).catch((error) => logger.warn("Giving up the backup place failed:", error));
