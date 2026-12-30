import type { SupabaseClient } from "@supabase/supabase-js";

import { AppSchema } from "@/lib/powersync/AppSchema";
import { db, reconnectCloud } from "@/lib/powersync/db";
import { SupabaseConnector } from "@/lib/powersync/SupabaseConnector";
import { flushAllBlockDocumentPersisters } from "@/lib/notes/editor/block-persister";
import { flushLockedNotes } from "@/lib/notes/locked/open-note";
import { flushAllUpdates } from "@/lib/shared/debounced-update";
import { resetSearchIndex } from "@/lib/search/search-index";
import { logger } from "@/lib/shared/logger";
import { savedServer, saveServer, type ServerConfig } from "@/lib/shared/server-config";
import { deviceOwnerId, rememberStorage, type StorageMode } from "@/lib/shared/storage-mode";
import { missingFiles, fetchMissingFiles } from "@/lib/storage/attachment-sync";
import { createClient } from "@/lib/supabase/client";

import { readAccountRows } from "./account-rows";
import { checkSyncServer } from "./check-sync-server";
import { planMerge, SYNCED_TABLES, type AccountRows, type DeviceRows, type MergePlan, type MergeSummary, type Row, type Winner } from "./merge-plan";

/** SQLite's limit on values in one statement is far higher; the native bridge is happier with less. */
const VALUES_PER_INSERT = 900;

type Reader = { getAll<T>(sql: string, params?: unknown[]): Promise<T[]> };
type Writer = Reader & { execute(sql: string, params?: unknown[]): Promise<unknown> };

const columnsOf = new Map(AppSchema.tables.map((table) => [table.name, ["id", ...table.columns.map((c) => c.name)]]));

export async function readDeviceRows(ctx: Reader): Promise<DeviceRows> {
  const rows = {} as DeviceRows;
  for (const table of SYNCED_TABLES) rows[table] = await ctx.getAll<Row>(`SELECT * FROM ${table}`);
  return rows;
}

export async function writeDeviceState(ctx: Writer, state: Record<string, string>): Promise<void> {
  for (const [id, value] of Object.entries(state)) {
    await ctx.execute("DELETE FROM device_state WHERE id = ?", [id]);
    await ctx.execute("INSERT INTO device_state (id, value) VALUES (?, ?)", [id, value]);
  }
}

async function insertRows(ctx: Writer, rows: DeviceRows): Promise<void> {
  for (const table of SYNCED_TABLES) {
    const columns = columnsOf.get(table)!;
    const size = Math.floor(VALUES_PER_INSERT / columns.length);
    for (let i = 0; i < rows[table].length; i += size) {
      const part = rows[table].slice(i, i + size);
      const values = part.map(() => `(${columns.map(() => "?").join(", ")})`).join(", ");
      await ctx.execute(
        `INSERT INTO ${table} (${columns.join(", ")}) VALUES ${values}`,
        part.flatMap((row) => columns.map((column) => row[column] ?? null)),
      );
    }
  }
}

/**
 * Empties the synced tables and forgets how far the last account had downloaded.
 * Without the second, the next account would count as already downloaded, and the
 * file sweep would delete its files. Keeps what is on this device only.
 */
const clearSynced = (ctx: Writer) => ctx.execute("SELECT powersync_clear(0)");

/** Puts these rows in place of everything on the device, this device's own queued to upload once each. */
export async function replaceDeviceRows(ctx: Writer, { rows, standIns }: Partial<Pick<MergePlan, "rows" | "standIns">>): Promise<void> {
  await clearSynced(ctx);
  if (standIns) {
    await insertRows(ctx, standIns);
    // Those are the account's already, so they have nothing to upload.
    await ctx.execute("DELETE FROM ps_crud");
  }
  if (rows) await insertRows(ctx, rows);
}

export async function saveOpenEdits(): Promise<void> {
  await flushAllBlockDocumentPersisters();
  await flushLockedNotes();
  await flushAllUpdates();
}

/** A server and the account signed in to on it, before the device uses either. */
export interface SyncTarget {
  server: ServerConfig;
  account: { id: string; email: string };
  client: SupabaseClient;
  session: { access_token: string; refresh_token: string };
  /** The session is the one this device already uses, so there is none to take over. */
  current?: boolean;
}

export type SwitchPreview =
  /** This device already belongs to the account. `redownload`: from another PowerSync. */
  | { kind: "same"; waiting: number; redownload: boolean }
  | { kind: "merge"; accountTotal: number; summary: MergeSummary; rows: AccountRows; leaving: Leaving | null };

/** What stays behind when the device moves from one account to another. */
export interface Leaving {
  /** Changes the old account never got. They go to the new one only. */
  waiting: number;
  /** Files that are only in the old account. */
  filesLeft: number;
  /** The old account never finished downloading, so only part of it can move. */
  incomplete: boolean;
}

async function countWaiting(ctx: Reader): Promise<number> {
  return (await ctx.getAll<{ n: number }>("SELECT count(*) AS n FROM ps_crud"))[0]?.n ?? 0;
}

/** The account and server these rows last synced with, if any. */
async function currentLink(): Promise<{ account: string; server: ServerConfig | null } | null> {
  const rows = await db.getAll<{ id: string; value: string }>("SELECT id, value FROM device_state WHERE id IN ('account', 'server')");
  const { account, server } = Object.fromEntries(rows.map((row) => [row.id, row.value]));
  return account ? { account, server: server ? (JSON.parse(server) as ServerConfig) : savedServer() } : null;
}

export async function previewSwitch({ server, account, client, session }: SyncTarget): Promise<SwitchPreview> {
  await checkSyncServer(server.powersyncUrl, session.access_token);
  await saveOpenEdits();
  const link = await currentLink();
  if (link?.account === account.id && link.server?.supabaseUrl === server.supabaseUrl) {
    return { kind: "same", waiting: await countWaiting(db), redownload: link.server.powersyncUrl !== server.powersyncUrl };
  }
  const device = await readDeviceRows(db);
  const rows = await readAccountRows(client, device);
  const { summary } = planMerge(device, rows, { from: deviceOwnerId(), to: account.id }, "account");
  const leaving = link && { waiting: await countWaiting(db), filesLeft: (await missingFiles()).length, incomplete: db.currentStatus?.hasSynced === false };
  return { kind: "merge", accountTotal: rows.total, summary, rows, leaving };
}

/** Sends everything queued straight to the account, without PowerSync being connected. */
async function uploadWaiting(client: SupabaseClient): Promise<void> {
  const connector = new SupabaseConnector(client);
  for (let left = await countWaiting(db); left > 0; ) {
    await connector.uploadData(db);
    const now = await countWaiting(db);
    if (now >= left) throw new Error("Some changes couldn't upload. Try again in a moment.");
    left = now;
  }
}

/** Points the device at the target. All of it happens or none does; the caller reloads the app after. */
export async function applySwitch(target: SyncTarget, preview: SwitchPreview, winner: Winner): Promise<void> {
  const { server, account, client, session } = target;
  await saveOpenEdits();
  // The old connection must not write or upload while the rows move.
  await db.disconnect();
  try {
    if (preview.kind === "same" && preview.redownload) await uploadWaiting(client);
    await db.writeTransaction(async (tx) => {
      if (preview.kind === "merge") {
        // Planned again from the rows as they are now, not as they were for the preview.
        await replaceDeviceRows(tx, planMerge(await readDeviceRows(tx), preview.rows, { from: deviceOwnerId(), to: account.id }, winner));
      } else if (preview.redownload) {
        // Another PowerSync counts its changes afresh, so the old position means nothing to it.
        if ((await countWaiting(tx)) > 0) throw new Error("Something changed just now. Try again.");
        await clearSynced(tx);
      }
      await writeDeviceState(tx, { mode: "cloud", owner: account.id, account: account.id, server: JSON.stringify(server) });
    });
  } catch (error) {
    void reconnectCloud().catch((failure) => logger.warn("Reconnecting failed:", failure));
    throw error;
  }
  const old = createClient();
  const leaves = preview.kind === "merge" && preview.leaving !== null;
  rememberStorage("cloud", account.id);
  // The rows have moved, so nothing below may fail the switch. At worst the app asks to sign in again.
  if (leaves) await old.auth.signOut({ scope: "local" }).catch((error) => logger.warn("Signing out of the old account failed:", error));
  saveServer(server);
  if (!target.current) {
    const { error } = await createClient().auth.setSession(session).catch((failure: unknown) => ({ error: failure }));
    if (error) logger.warn("Keeping the session failed:", error);
  }
  // Page ids changed, so it is built afresh on the next start.
  await resetSearchIndex().catch((error) => logger.warn("Search index reset failed:", error));
}

/** Files that are only in the cloud. Fetches them, and says how many it couldn't. */
export async function bringFilesHere(onProgress?: (done: number, total: number) => void): Promise<number> {
  return fetchMissingFiles(await missingFiles(), onProgress);
}

/** Turns sync off. The rows stay here, and so does the account's copy. */
export async function switchToOffline(): Promise<void> {
  await saveOpenEdits();
  const owner = deviceOwnerId();
  await db.disconnect();
  await db.writeTransaction((tx) => writeDeviceState(tx, { mode: "offline" satisfies StorageMode, owner }));
  rememberStorage("offline", owner);
  await createClient().auth.signOut({ scope: "local" });
}
