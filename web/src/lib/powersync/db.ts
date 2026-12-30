import { PowerSyncDatabase } from '@powersync/capacitor';
import { AppSchema } from './AppSchema';
import { SupabaseConnector } from './SupabaseConnector';
import { logger as log } from '../shared/logger';
import { deviceOwnerId, IS_ANDROID_BUILD, rememberStorage, storageMode } from '../shared/storage-mode';
import { savedServer, saveServer, type ServerConfig } from '../shared/server-config';
import { createClient } from '../supabase/client';
import { ensureSearchIndex, primeSearchIndexLocal, buildSearchIndexAfterSync, resetSearchIndex } from '../search/search-index';
import { primeAttachmentsLocal, syncAttachmentsAfterSync } from '../storage/attachment-sync';
import { watchLockedCopies } from '../notes/locked/clear-copies';
import { clearRememberedQueries } from '@/hooks/use-cached-query';

export const db = new PowerSyncDatabase({
  schema: AppSchema,
  database: {
    dbFilename: 'todo-app.sqlite'
  }
});

let isLocalReady = false;
let isCloudConnected = false;

/** The database has the last word on this device's mode, owner and server; see `storage-mode.ts`. */
async function agreeOnStorage() {
  const rows = await db.getAll<{ id: string; value: string }>("SELECT id, value FROM device_state");
  const state = Object.fromEntries(rows.map((row) => [row.id, row.value]));
  if (state.owner) {
    if (state.mode === 'cloud') {
      const server = savedServer();
      if (state.server) saveServer(JSON.parse(state.server) as ServerConfig);
      else if (server) await db.execute("INSERT INTO device_state (id, value) VALUES ('server', ?)", [JSON.stringify(server)]);
    }
    return rememberStorage(state.mode === 'cloud' ? 'cloud' : 'offline', state.owner);
  }
  const owner = deviceOwnerId();
  await db.execute("INSERT INTO device_state (id, value) VALUES ('owner', ?), ('mode', ?)", [owner, storageMode()]);
  // Reset while syncing: the rows about to download are still this account's.
  if (storageMode() === 'cloud') await db.execute("INSERT INTO device_state (id, value) VALUES ('account', ?)", [owner]);
}

/** Phase 1: Open local SQLite — fast, no network. UI can render after this. */
export const initLocal = async () => {
  if (isLocalReady || typeof window === 'undefined') return;
  isLocalReady = true;
  log.info("Initializing local SQLite database...");
  await db.init();
  log.info("Local database ready");
  if (IS_ANDROID_BUILD) await agreeOnStorage();
  // Open the local search index and catch up any offline edits (never blocks UI).
  await ensureSearchIndex();
  void primeSearchIndexLocal();
  // Start the attachment reconciler and flush any bytes left pending offline.
  primeAttachmentsLocal();
  watchLockedCopies();
};

/** Phase 2: Connect to PowerSync cloud — runs in background, doesn't block UI. */
export const connectCloud = async () => {
  if (isCloudConnected || typeof window === 'undefined' || storageMode() === 'offline') return;
  if (IS_ANDROID_BUILD) {
    // Signed out, or as someone else: these rows are not that account's to receive.
    const { data: { session } } = await createClient().auth.getSession();
    if (session?.user.id !== deviceOwnerId()) return log.warn("Not signed in as this device's account; staying offline");
  }
  isCloudConnected = true;
  log.info("Connecting to PowerSync cloud...");
  const connector = new SupabaseConnector();
  await db.connect(connector, {
    crudUploadThrottleMs: 2000,
    retryDelayMs: 5000
  });
  log.info("Cloud connection established");
  // Build the search index once after the first sync, then keep it live.
  void buildSearchIndexAfterSync();
  // Enable attachment uploads + the orphan sweep once the first sync confirms.
  void syncAttachmentsAfterSync();
};

/** Disconnect and reconnect to PowerSync cloud. */
export const reconnectCloud = async () => {
  if (typeof window === 'undefined') return;
  log.info("Reconnecting to cloud...");
  await db.disconnect();
  isCloudConnected = false;
  await connectCloud();
};

/** Delete local SQLite database and re-sync all data from the cloud. */
export const resetLocalDatabase = async () => {
  if (typeof window === 'undefined') return;
  log.info("Resetting local database...");
  // Drop the search index while the DB is still open — it's not PowerSync-managed,
  // so disconnectAndClear leaves it behind and the rebuild would otherwise be skipped.
  await resetSearchIndex();
  // Disconnect from cloud sync
  await db.disconnect();
  log.info("Disconnected from cloud");
  // Delete all local data
  await db.disconnectAndClear();
  // Remembered query results describe rows that no longer exist; a screen must
  // not paint them back over an empty database.
  clearRememberedQueries();
  log.info("Local data cleared");
  // Reset flags so we can re-initialize
  isLocalReady = false;
  isCloudConnected = false;
  // Re-initialize
  await initLocal();
  await connectCloud();
  log.info("Reset complete — re-syncing from cloud");
};
