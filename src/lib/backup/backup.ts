import { Capacitor } from "@capacitor/core";
import { format } from "date-fns";

import { readDeviceRows, replaceDeviceRows, saveOpenEdits, writeDeviceState } from "@/lib/cloud-switch/switch";
import { db } from "@/lib/powersync/db";
import { resetSearchIndex } from "@/lib/search/search-index";
import { logger } from "@/lib/shared/logger";
import { deviceOwnerId, rememberStorage, storageMode } from "@/lib/shared/storage-mode";
import { fetchMissingFiles, missingFiles } from "@/lib/storage/attachment-sync";
import * as blobStore from "@/lib/storage/local-blob-store";

import { DATA_ENTRY, fileEntry, readBackup, writeBackup, type Backup } from "./format";
import { BackupFiles } from "./native";

/** Bytes sent to the native side at once. A multiple of 3, so each piece is whole base64. */
const PIECE = 768 * 1024;
const LAST_BACKUP_KEY = "last-backup";

export type Progress = (text: string) => void;

export const lastBackup = () => window.localStorage.getItem(LAST_BACKUP_KEY);

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error ?? new Error("Couldn't read a file."));
    reader.readAsDataURL(blob);
  });
}

async function writeEntry(name: string, blob: Blob): Promise<void> {
  let at = 0;
  do {
    await BackupFiles.write({ name, base64: await toBase64(blob.slice(at, at + PIECE)) });
    at += PIECE;
  } while (at < blob.size);
}

// The cache holds one backup at a time, so everything that uses it waits its turn.
let turn: Promise<unknown> = Promise.resolve();
export function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = turn.catch(() => {}).then(work);
  turn = next.catch(() => {});
  return next;
}
const clearCache = () => BackupFiles.clear().catch((error) => logger.warn("Clearing the backup cache failed:", error));

export interface Built {
  createdAt: string;
  /** Files this device couldn't get. */
  missing: number;
}

/** Builds the zip in the cache and hands it to `save`, then clears the cache. Call it in turn. */
export async function buildBackup<T>(onProgress: Progress, save: (built: Built) => Promise<T>): Promise<T> {
  await saveOpenEdits();
  await fetchMissingFiles(await missingFiles(), (done, total) => onProgress(`Downloading file ${done + 1} of ${total}.`));
  onProgress("Collecting your data.");
  try {
    const createdAt = new Date().toISOString();
    // One transaction, so a change made meanwhile is in every table or in none.
    const rows = await db.readTransaction((tx) => readDeviceRows(tx));
    await BackupFiles.begin();
    await writeEntry(DATA_ENTRY, new Blob([writeBackup({ createdAt, owner: deviceOwnerId(), rows })]));
    let missing = 0;
    for (const [index, { id }] of rows.attachments.entries()) {
      onProgress(`Adding file ${index + 1} of ${rows.attachments.length}.`);
      const blob = await blobStore.get(id);
      if (blob) await writeEntry(fileEntry(id), blob);
      else missing++;
    }
    return await save({ createdAt, missing });
  } finally {
    await clearCache();
  }
}

/** Writes everything to a new file where the user says. */
export function makeBackup(onProgress: Progress): Promise<{ saved: boolean; missing: number }> {
  return inTurn(() => buildBackup(onProgress, async ({ createdAt, missing }) => {
    onProgress("Choose where to save it. Large backups take a while to copy.");
    const { saved } = await BackupFiles.save({ fileName: `Dash backup ${format(new Date(createdAt), "yyyy-MM-dd HHmm")}.zip` });
    if (saved) window.localStorage.setItem(LAST_BACKUP_KEY, createdAt);
    return { saved, missing };
  }));
}

export interface OpenedBackup extends Backup {
  path: string;
  /** Attachments whose bytes came with it. */
  files: string[];
}

const readUnpacked = async (path: string, name: string) => {
  const response = await fetch(Capacitor.convertFileSrc(`${path}/${name}`));
  if (!response.ok) throw new Error("This backup is damaged.");
  return response;
};

/** An unpacked backup is in the cache, waiting for the user's answer. */
let restoreOpen = false;
export const isRestoreOpen = () => restoreOpen;

/** Lets the user pick a backup and reads it. Changes nothing. Null when they backed out. */
export function openBackup(): Promise<OpenedBackup | null> {
  return inTurn(async () => {
    const { path, files = [] } = await BackupFiles.open();
    if (!path) return null;
    restoreOpen = true;
    return { ...readBackup(await (await readUnpacked(path, DATA_ENTRY)).text()), path, files };
  });
}

/** Puts the backup in place of everything here. All rows change or none do; the caller reloads the app after. */
export async function restoreBackup(backup: OpenedBackup, onProgress: Progress): Promise<void> {
  // Restored rows would look like edits, and overwrite the account.
  if (storageMode() === "cloud") throw new Error("Turn off cloud sync first.");
  await saveOpenEdits();
  // Files first: an extra one does no harm, a row without its file does.
  const carried = new Set(backup.files);
  const wanted = backup.rows.attachments.filter((row) => carried.has(row.id));
  for (const [index, row] of wanted.entries()) {
    onProgress(`Restoring file ${index + 1} of ${wanted.length}.`);
    const bytes = await (await readUnpacked(backup.path, fileEntry(row.id))).arrayBuffer();
    await blobStore.put(row.id, new Blob([bytes], { type: String(row.mime_type ?? "") }));
  }
  onProgress("Restoring your data.");
  const before = await db.getAll<{ id: string }>("SELECT id FROM attachments");
  await db.writeTransaction(async (tx) => {
    // Nothing to upload: turning sync on later compares these rows with the account's.
    await replaceDeviceRows(tx, { standIns: backup.rows });
    await tx.execute("DELETE FROM device_state WHERE id IN ('account', 'server')");
    await writeDeviceState(tx, { mode: "offline", owner: backup.owner });
  });
  rememberStorage("offline", backup.owner);
  const now = new Set(backup.rows.attachments.map((row) => row.id));
  for (const { id } of before) if (!now.has(id)) await blobStore.remove(id).catch(() => {});
  await resetSearchIndex().catch((error) => logger.warn("Search index reset failed:", error));
}

export function discardBackupFiles(): Promise<void> {
  return inTurn(async () => {
    await clearCache();
    restoreOpen = false;
  });
}
