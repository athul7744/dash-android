/**
 * Times folders, locked notes and clean-up on a database of 20,000 made-up notes.
 *
 *   node scripts/note-speed.mjs
 *
 * The SQL and the encryption are the app's own, loaded through Vite with the few
 * modules that need a browser swapped out. The tables, views and indexes are made
 * by PowerSync's own SQLite build, which has its extension in it. That build runs
 * as WebAssembly, as on the website; the phone runs native code, so what needs no
 * PowerSync function is timed again on a copy with Node's native SQLite.
 *
 * The database is in the temp folder and goes at the end. Fails when a query
 * doesn't use its index.
 */
import { randomUUID } from "node:crypto";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

import * as SQLite from "@journeyapps/wa-sqlite";
import openWasm from "@journeyapps/wa-sqlite/dist/wa-sqlite.mjs";
import { FacadeVFS } from "@journeyapps/wa-sqlite/src/FacadeVFS.js";
import { createServer } from "vite";

const NOTES = 20_000;
const FOLDERS = 200;
const LEVELS = 5;
const TAGS = 40;
const LOCKED = 500;
const RUNS = 10;
const VACUUM_RUNS = 3;
const PASSWORD = "made-up password";

// The Android app's settings (`@powersync/capacitor`). Exclusive, as the file layer below has no shared memory.
const SETTINGS = ["journal_mode = WAL", "synchronous = NORMAL", "cache_size = -51200", "temp_store = MEMORY", "recursive_triggers = TRUE"];

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "dash-note-speed-"));

/** Files in the temp folder for the WebAssembly build, which can only reach what JavaScript gives it. Takes bare names: a path can be too long for it. */
class DiskVFS extends FacadeVFS {
  open = new Map();

  jOpen(name, id, flags, outFlags) {
    const file = path.join(folder, name || `temp-${randomUUID()}`);
    if (!fs.existsSync(file)) {
      if (!(flags & SQLite.SQLITE_OPEN_CREATE)) return SQLite.SQLITE_CANTOPEN;
      fs.writeFileSync(file, "");
    }
    this.open.set(id, { handle: fs.openSync(file, "r+"), file, temporary: !!(flags & SQLite.SQLITE_OPEN_DELETEONCLOSE) });
    outFlags.setInt32(0, flags, true);
    return SQLite.SQLITE_OK;
  }

  jClose(id) {
    const { handle, file, temporary } = this.open.get(id);
    this.open.delete(id);
    fs.closeSync(handle);
    if (temporary) fs.rmSync(file, { force: true });
    return SQLite.SQLITE_OK;
  }

  jRead(id, data, offset) {
    const read = fs.readSync(this.open.get(id).handle, data.subarray(), 0, data.byteLength, offset);
    if (read === data.byteLength) return SQLite.SQLITE_OK;
    data.fill(0, read);
    return SQLite.SQLITE_IOERR_SHORT_READ;
  }

  jWrite(id, data, offset) {
    fs.writeSync(this.open.get(id).handle, data.subarray(), 0, data.byteLength, offset);
    return SQLite.SQLITE_OK;
  }

  jTruncate(id, size) {
    fs.ftruncateSync(this.open.get(id).handle, size);
    return SQLite.SQLITE_OK;
  }

  jSync(id) {
    fs.fsyncSync(this.open.get(id).handle);
    return SQLite.SQLITE_OK;
  }

  jFileSize(id, size) {
    size.setBigInt64(0, BigInt(fs.fstatSync(this.open.get(id).handle).size), true);
    return SQLite.SQLITE_OK;
  }

  jDelete(name) {
    fs.rmSync(path.join(folder, name), { force: true });
    return SQLite.SQLITE_OK;
  }

  jAccess(name, flags, out) {
    out.setInt32(0, fs.existsSync(path.join(folder, name)) ? 1 : 0, true);
    return SQLite.SQLITE_OK;
  }
}

/** PowerSync's SQLite, behind the methods the app calls on its database. */
async function openPowerSync(name) {
  const wasm = createRequire(import.meta.url).resolve("@journeyapps/wa-sqlite/dist/wa-sqlite.wasm");
  const wasmModule = await openWasm({ wasmBinary: fs.readFileSync(wasm) });
  const sqlite = SQLite.Factory(wasmModule);
  wasmModule.ccall("powersync_init_static", "int", []);
  sqlite.vfs_register(new DiskVFS("disk", wasmModule), true);
  const handle = await sqlite.open_v2(name);

  const getAll = async (sql, params = []) => {
    const rows = [];
    for await (const statement of sqlite.statements(handle, sql)) {
      if (params.length) sqlite.bind_collection(statement, params);
      const names = sqlite.column_names(statement);
      while ((await sqlite.step(statement)) === SQLite.SQLITE_ROW) {
        const row = sqlite.row(statement);
        rows.push(Object.fromEntries(names.map((name, i) => [name, row[i]])));
      }
    }
    return rows;
  };
  const db = {
    getAll,
    execute: getAll,
    getOptional: async (sql, params) => (await getAll(sql, params))[0] ?? null,
    async writeTransaction(run) {
      await getAll("BEGIN IMMEDIATE");
      try {
        const result = await run(db);
        await getAll("COMMIT");
        return result;
      } catch (error) {
        await getAll("ROLLBACK");
        throw error;
      }
    },
    close: () => sqlite.close(handle),
  };
  await getAll("PRAGMA locking_mode = EXCLUSIVE");
  for (const setting of SETTINGS) await getAll(`PRAGMA ${setting}`);
  return db;
}

function openNative(file) {
  const sqlite = new DatabaseSync(file);
  for (const setting of SETTINGS) sqlite.exec(`PRAGMA ${setting}`);
  const getAll = async (sql, params = []) => sqlite.prepare(sql).all(...params);
  return { getAll, execute: getAll, close: () => sqlite.close() };
}

// --- The app's code ---

/** What the swapped-in modules reach: the database, and a stand-in for the query hook. */
const shared = (globalThis.noteSpeed = {
  db: null,
  asked: [],
  answers: new Map(),
  ask(sql, params = []) {
    shared.asked.push({ sql, params });
    return { data: shared.answers.get(sql) ?? [], isLoading: false, isStale: false };
  },
});

const STAND_INS = {
  react: "export const useMemo = (run) => run();",
  "@powersync/react": "export const useQuery = (...args) => globalThis.noteSpeed.ask(...args);",
  "@/hooks/use-cached-query": "export const useCachedQuery = (...args) => globalThis.noteSpeed.ask(...args); export const clearRememberedQueries = () => {};",
  "@/lib/powersync/db": "export const db = globalThis.noteSpeed.db;",
  "@/lib/powersync/server-tables": "export const requireServerTable = async () => {};",
  "@/lib/shared/auth": "export const getCurrentUserId = async () => 'made-up-user';",
};

function startVite() {
  return createServer({
    root,
    configFile: false,
    logLevel: "error",
    appType: "custom",
    cacheDir: path.join(folder, "vite"),
    server: { middlewareMode: true, ws: false, watch: null },
    // Or Vite would leave these to Node, and the stand-ins would be missed.
    ssr: { noExternal: ["react", "@powersync/react"] },
    optimizeDeps: { noDiscovery: true },
    plugins: [
      {
        name: "stand-ins",
        enforce: "pre",
        // The "@" too, as an alias would be worked out before this sees the name.
        resolveId(id, importer) {
          if (id in STAND_INS) return `\0stand-in:${id}`;
          return id.startsWith("@/") ? this.resolve(path.join(root, "src", id.slice(2)), importer) : undefined;
        },
        load: (id) => (id.startsWith("\0stand-in:") ? STAND_INS[id.slice("\0stand-in:".length)] : undefined),
      },
    ],
  });
}

/** The query a hook asks, without React. */
function queriesOf(hook) {
  shared.asked = [];
  hook();
  return shared.asked;
}

// --- Made-up notes ---

const WORDS = "river paper window garden morning letter coffee station winter project budget meeting recipe holiday engine library village market summer planet bridge kitchen doctor music camera ticket forest island school mirror".split(" ");
let seed = 7;
/** The same notes every run, so two runs can be compared. */
const random = (below) => {
  seed = (seed + 0x6d2b79f5) | 0;
  let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
  return Math.floor((((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296) * below);
};
const words = (count) => Array.from({ length: count }, () => (random(4) ? WORDS[random(WORDS.length)] : `word${random(20_000)}`)).join(" ");
const at = (minutes) => new Date(Date.UTC(2024, 0, 1) + minutes * 60_000).toISOString();
const paragraph = (count) => JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words(count) }] }] });

async function insert(db, table, rows) {
  const names = Object.keys(rows[0]);
  const values = names.map((name) => `json_extract(value, '$.${name}')`).join(", ");
  for (let i = 0; i < rows.length; i += 5000) {
    await db.execute(`INSERT INTO ${table} (${names.join(", ")}) SELECT ${values} FROM json_each(?)`, [JSON.stringify(rows.slice(i, i + 5000))]);
  }
}

function makeNotes() {
  const folders = [];
  const levels = new Map();
  for (let i = 0; i < FOLDERS; i++) {
    // The first few are one inside another, so every level is there.
    const parent = i < LEVELS ? folders[i - 1] : random(4) ? folders[random(folders.length)] : undefined;
    const nested = parent && levels.get(parent.id) < LEVELS ? parent : undefined;
    const row = { id: randomUUID(), user_id: "u", name: words(2), color: "slate", parent_id: nested?.id ?? null, sort_rank: `0|${String(i).padStart(6, "0")}:` };
    levels.set(row.id, nested ? levels.get(nested.id) + 1 : 1);
    folders.push(row);
  }
  const tags = Array.from({ length: TAGS }, (_, i) => ({ id: randomUUID(), user_id: "u", name: `tag${i}`, color: "slate" }));
  const pages = [];
  const blocks = [];
  const tagged = [];
  for (let i = 0; i < NOTES; i++) {
    // A tenth in one big folder, a tenth in none, the rest spread out.
    const share = random(10);
    const folderId = share === 0 ? folders[0].id : share === 1 ? null : folders[random(FOLDERS)].id;
    const id = randomUUID();
    const properties = JSON.stringify({ ...(random(3) ? {} : { emoji: "note" }), ...(random(30) ? {} : { favorite: true }) });
    pages.push({ id, user_id: "u", title: words(4), properties, folder_id: folderId, created_at: at(i), updated_at: at(i + random(200_000)) });
    for (let b = 0, count = 2 + random(4); b < count; b++) {
      blocks.push({ id: randomUUID(), user_id: "u", page_id: id, type: "paragraph", content: paragraph(15 + random(50)), sort_rank: `0|${b}:`, updated_at: at(i) });
    }
    if (!random(4)) tagged.push({ id: randomUUID(), user_id: "u", entity_id: id, entity_kind: "note", tag_id: tags[random(TAGS)].id });
  }
  return { folders, tags, pages, blocks, tagged, depth: Math.max(...levels.values()) };
}

/** About `size` characters of JSON, shaped like a locked note. */
function noteContent(size) {
  const blocks = [];
  for (let length = 0; length < size; length += blocks.at(-1).content.length + 130) {
    blocks.push({ id: randomUUID(), parent_block_id: null, type: "paragraph", content: paragraph(size > 10_000 ? 60 : 20), sort_rank: `0|${blocks.length}:` });
  }
  return { blocks, properties: {}, files: [] };
}

// --- Measuring ---

const table = [];
const opened = [];

/** One run to warm up, then the median and worst of the rest. `before` isn't timed. */
async function measure(name, engine, run, { runs = RUNS, before } = {}) {
  const times = [];
  for (let i = 0; i <= runs; i++) {
    await before?.(i);
    const start = performance.now();
    await run(i);
    if (i > 0) times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  const median = (times[Math.floor((runs - 1) / 2)] + times[Math.ceil((runs - 1) / 2)]) / 2;
  table.push({ what: name, engine, "median ms": +median.toFixed(2), "worst ms": +times.at(-1).toFixed(2), runs });
}

async function checkPlan(db, name, { sql, params }, index) {
  const plan = (await db.getAll(`EXPLAIN QUERY PLAN ${sql}`, params)).map((row) => row.detail);
  console.log(`\n${name}\n  ${plan.join("\n  ")}`);
  if (index && !plan.some((line) => line.includes(`INDEX ${index} `))) {
    console.error(`  FAILED: doesn't use ${index}`);
    process.exitCode = 1;
  }
}

const megabytes = (file) => `${(fs.statSync(file).size / 1024 / 1024).toFixed(0)} MB`;

async function main(vite) {
  const file = path.join(folder, "notes.sqlite");
  const db = (shared.db = await openPowerSync("notes.sqlite"));
  opened.push(db);
  const load = (name) => vite.ssrLoadModule(`/src/${name}`);
  const { AppSchema } = await load("lib/powersync/AppSchema.ts");
  const { useRecentNotePages } = await load("hooks/use-notes.ts");
  const { useFolders } = await load("hooks/use-folders.ts");
  const keys = await load("lib/encryption/keys.ts");
  const items = await load("lib/encryption/items.ts");
  const { NOTE_ITEM, NOTE_KEYS } = await load("lib/notes/locked/content.ts");
  const search = await load("lib/search/search-index.ts");
  const { deriveNotePage } = await load("lib/search/derive-text.ts");

  // --- Fill ---

  const started = performance.now();
  await db.writeTransaction((tx) => tx.execute("SELECT powersync_init()"));
  await db.writeTransaction((tx) => tx.execute("SELECT powersync_replace_schema(?)", [JSON.stringify(AppSchema.toJSON())]));
  const [{ version }] = await db.getAll("SELECT powersync_rs_version() AS version");
  const made = makeNotes();
  await db.writeTransaction(async (tx) => {
    await insert(tx, "folders", made.folders);
    await insert(tx, "tags", made.tags);
    await insert(tx, "pages", made.pages);
    await insert(tx, "blocks", made.blocks);
    await insert(tx, "entity_tags", made.tagged);
  });

  const { id: keyId, key } = await keys.createKey(NOTE_KEYS, PASSWORD, db);
  const lockedIds = made.pages.slice(0, LOCKED).map((page) => page.id);
  const sealed = await Promise.all(lockedIds.map((id) => items.sealItem(NOTE_ITEM, id, keyId, key, noteContent(2000))));
  await db.writeTransaction(async (tx) => {
    for (const item of sealed) await items.insertSealedItem(item, [], tx);
  });

  // The app makes the search tables; the rows go in here, as its own build looks for each old row first.
  await search.ensureSearchIndex();
  const contents = new Map();
  for (const block of made.blocks) contents.set(block.page_id, [...(contents.get(block.page_id) ?? []), block.content]);
  const docs = made.pages.map((page) => deriveNotePage(page, contents.get(page.id), ""));
  for (let i = 0; i < docs.length; i += 100) {
    await db.writeTransaction((tx) => insert(tx, "search_index", docs.slice(i, i + 100).map(({ kind, id, title, body, aux }) => ({ kind, entity_id: id, title, body, aux }))));
  }
  await db.execute("PRAGMA wal_checkpoint(TRUNCATE)");

  const copy = path.join(folder, "native.sqlite");
  fs.copyFileSync(file, copy);
  const native = openNative(copy);
  opened.push(native);
  console.log(`${NOTES} notes, ${made.blocks.length} blocks, ${FOLDERS} folders in ${made.depth} levels, ${LOCKED} locked notes; ${megabytes(file)}, made in ${((performance.now() - started) / 1000).toFixed(1)} s`);
  console.log(`PowerSync core ${version}; native SQLite ${process.versions.sqlite}; Node ${process.version}; ${os.cpus()[0].model.trim()}`);

  // --- Query plans ---

  const inFolder = new Map();
  for (const { folder_id: id } of made.pages) if (id) inFolder.set(id, (inFolder.get(id) ?? 0) + 1);
  const usual = made.folders[100].id;
  const big = made.folders[0].id;
  const open = (filter, limit) => queriesOf(() => useRecentNotePages(limit, filter))[0];
  // The list starts at 16 and grows by 16 as it is scrolled (`RECENT_PAGE_SIZE` in NotesWorkspace).
  const screens = {
    [`open a folder (${inFolder.get(usual)} notes, first 16)`]: open({ folderId: usual }, 16),
    [`open the big folder (${inFolder.get(big)} notes, first 16)`]: open({ folderId: big }, 16),
    "the big folder, scrolled to 320": open({ folderId: big }, 320),
    "open notes in no folder (first 16)": open("unfiled", 16),
    "open all notes (first 16)": open(null, 16),
  };
  const [folderRows, folderCounts] = queriesOf(useFolders);

  let encryptedRows;
  await items.readItems(new Map([[keyId, key]]), NOTE_ITEM, lockedIds[0], {
    getAll: (sql, params) => {
      encryptedRows = { sql, params };
      return db.getAll(sql, params);
    },
  });

  await checkPlan(db, "Opening a folder", Object.values(screens)[0], "ps_data__pages__folder");
  await checkPlan(db, "Notes in no folder", screens["open notes in no folder (first 16)"]);
  await checkPlan(db, "Folder counts", folderCounts);
  await checkPlan(db, "A note's encrypted rows", encryptedRows, "ps_data__encrypted_items__item");

  // --- Folder screens ---

  const engines = [["PowerSync wasm", db], ["native", native]];
  for (const [engine, on] of engines) {
    for (const [name, { sql, params }] of Object.entries(screens)) await measure(name, engine, () => on.getAll(sql, params));
    await measure("folder counts, query only", engine, () => on.getAll(folderCounts.sql));
    await measure("folder counts and tree", engine, async () => {
      for (const { sql } of [folderRows, folderCounts]) shared.answers.set(sql, await on.getAll(sql));
      useFolders();
    });
    await measure("find a note's encrypted rows", engine, (i) => on.getAll(encryptedRows.sql, [NOTE_ITEM, lockedIds[i]]));
  }

  // --- Search index and file clean-up, before the long notes below make the file bigger ---

  for (const [engine, on] of engines) {
    const optimize = () => on.execute("INSERT INTO search_index(search_index) VALUES ('optimize')");
    const start = performance.now();
    await optimize();
    const first = +(performance.now() - start).toFixed(2);
    table.push({ what: "search 'optimize', first after the build", engine, "median ms": first, "worst ms": first, runs: 1 });
    const change = async (i) => {
      const { kind, id, title, aux } = docs[i];
      await on.execute("DELETE FROM search_index WHERE entity_id = ?", [id]);
      await on.execute("INSERT INTO search_index (kind, entity_id, title, body, aux) VALUES (?, ?, ?, ?, ?)", [kind, id, title, words(100), aux]);
    };
    await measure("search 'optimize' after one note changed", engine, optimize, { before: change });
    await measure("find and delete one note in the search index", engine, (i) => on.execute("DELETE FROM search_index WHERE entity_id = ?", [docs[1000 + i].id]));
    await measure("VACUUM, then empty the log", engine, async () => {
      await on.execute("VACUUM");
      await on.execute("PRAGMA wal_checkpoint(TRUNCATE)");
    }, { runs: VACUUM_RUNS });
  }
  console.log(`\nAfter VACUUM: ${megabytes(file)} (PowerSync wasm), ${megabytes(copy)} (native)`);
  // --- Encryption ---

  const engine = "PowerSync wasm";
  await measure("unlock with the password (Argon2id)", "hash-wasm", () => keys.unlockKeys(NOTE_KEYS, PASSWORD, db));
  const open2 = new Map([[keyId, key]]);
  for (const [name, size, id] of [["short", 2_000, lockedIds[0]], ["long", 1024 * 1024, lockedIds[1]]]) {
    const content = noteContent(size);
    const label = `${name} note (${(JSON.stringify(content).length / 1024).toFixed(0)} KB)`;
    let ready;
    let old = (await items.readItems(open2, NOTE_ITEM, id, db)).map((row) => row.id);
    await measure(`encrypt a ${label}`, "WebCrypto", async () => {
      ready = await items.sealItem(NOTE_ITEM, id, keyId, key, content);
    });
    await measure(`encrypt and write a ${label}`, engine, async () => {
      ready = await items.sealItem(NOTE_ITEM, id, keyId, key, content);
      await db.writeTransaction((tx) => items.insertSealedItem(ready, old, tx));
      old = [ready.id];
    });
    await measure(`read and decrypt a ${label}`, engine, async () => {
      const [row, ...others] = await items.readItems(open2, NOTE_ITEM, id, db);
      if (others.length || row.problem || row.value.blocks.length !== content.blocks.length) throw new Error(`The ${name} note didn't come back whole`);
    });
  }
  console.log("\nTimes on this computer. A phone is slower.");
  console.table(table);
}

const vite = await startVite();
try {
  await main(vite);
} finally {
  await vite.close();
  // Windows can't delete a file that is still open.
  for (const database of opened) await database.close();
  fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
