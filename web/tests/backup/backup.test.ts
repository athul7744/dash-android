/// <reference types="vitest/globals" />

/** A backup out and back, on a real SQLite. A mistake here loses everything the user has. */
import { openTestDatabase, type TestDatabase } from "../tags/sqlite.helpers";

const h = vi.hoisted(() => ({
  db: null as unknown as Record<string, unknown>,
  owner: "11111111-1111-4111-8111-111111111111",
  mode: "offline",
  blobs: new Map<string, Blob>(),
  zip: new Map<string, Buffer>(),
  saves: true,
}));
vi.mock("@/lib/powersync/db", () => ({ db: new Proxy({}, { get: (_t, key: string) => h.db[key] }), reconnectCloud: vi.fn() }));
vi.mock("@/lib/powersync/SupabaseConnector", () => ({ SupabaseConnector: class {} }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: async () => h.owner }));
vi.mock("@/lib/shared/storage-mode", () => ({ deviceOwnerId: () => h.owner, storageMode: () => h.mode, rememberStorage: (mode: string, owner: string) => { h.mode = mode; h.owner = owner; } }));
vi.mock("@/lib/notes/editor/block-persister", () => ({ flushAllBlockDocumentPersisters: async () => {} }));
vi.mock("@/lib/shared/debounced-update", () => ({ flushAllUpdates: async () => {} }));
vi.mock("@/lib/storage/attachment-sync", () => ({ missingFiles: async () => [], fetchMissingFiles: async () => 0 }));
vi.mock("@/lib/storage/local-blob-store", () => ({ get: async (id: string) => h.blobs.get(id) ?? null, put: async (id: string, b: Blob) => void h.blobs.set(id, b), remove: async (id: string) => void h.blobs.delete(id) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/search/search-index", () => ({ resetSearchIndex: async () => {} }));
vi.mock("@capacitor/core", () => ({
  Capacitor: { convertFileSrc: (path: string) => path },
  registerPlugin: () => ({
    begin: async () => h.zip.clear(),
    write: async ({ name, base64 }: { name: string; base64: string }) => void h.zip.set(name, Buffer.concat([h.zip.get(name) ?? Buffer.alloc(0), Buffer.from(base64, "base64")])),
    save: async () => ({ saved: h.saves }),
    open: async () => ({ path: "zip", files: [...h.zip.keys()].filter((n) => n.startsWith("files/")).map((n) => n.slice(6)) }),
    clear: async () => {},
  }),
}));

import { lastBackup, makeBackup, openBackup, restoreBackup } from "@/lib/backup/backup";
import { describeRows, readBackup, writeBackup } from "@/lib/backup/format";
import { SYNCED_TABLES, type DeviceRows } from "@/lib/cloud-switch/merge-plan";

const OWNER = "11111111-1111-4111-8111-111111111111";
const quiet = () => {};
let db: TestDatabase;

async function fresh() {
  db = openTestDatabase();
  await db.execute("CREATE TABLE ps_crud (id INTEGER PRIMARY KEY, data TEXT)");
  await db.execute("CREATE TRIGGER q AFTER INSERT ON tasks BEGIN INSERT INTO ps_crud (data) VALUES (NEW.id); END");
  h.db = { ...db, readTransaction: db.writeTransaction };
}

beforeEach(async () => {
  const store = new Map<string, string>();
  vi.stubGlobal("window", { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } });
  vi.stubGlobal("fetch", async (path: string) => { const bytes = h.zip.get(path.replace("zip/", "")); return bytes ? new Response(new Uint8Array(bytes)) : new Response(null, { status: 404 }); });
  vi.stubGlobal("FileReader", class {
    result = "";
    onload = () => {};
    readAsDataURL(blob: Blob) { void blob.arrayBuffer().then((b) => { this.result = `data:;base64,${Buffer.from(b).toString("base64")}`; this.onload(); }); }
  });
  Object.assign(h, { owner: OWNER, mode: "offline", saves: true, blobs: new Map(), zip: new Map() });
  await fresh();
});
afterEach(() => vi.unstubAllGlobals());

describe("backup and restore", () => {
  const big = new Uint8Array(2_000_000).map((_, i) => i % 251);
  const fill = () => {
    for (let i = 0; i < 300; i++) db.insert("tasks", { id: `t${i}`, user_id: OWNER, title: `Tâsk ${i} 📝` });
    db.insert("attachments", { id: "a1", mime_type: "image/png", file_path: "p" });
    db.insert("attachments", { id: "a2", mime_type: "image/png", file_path: "q" });
    h.blobs.set("a1", new Blob([big]));
  };

  it("brings every row and byte back on another phone", async () => {
    fill();
    const tasks = db.all("SELECT * FROM tasks ORDER BY id");
    expect(await makeBackup(quiet)).toEqual({ saved: true, missing: 1 });
    expect(lastBackup()).toBeTruthy();

    await fresh();
    Object.assign(h, { owner: "99999999-9999-4999-8999-999999999999", blobs: new Map([["old", new Blob(["x"])]]) });
    db.insert("tasks", { id: "mine", title: "Goes" });
    db.insert("attachments", { id: "old" });
    db.insert("device_state", { id: "account", value: "someone" });
    const backup = (await openBackup())!;
    expect(backup.files).toEqual(["a1"]);
    await restoreBackup(backup, quiet);

    expect(db.all("SELECT * FROM tasks ORDER BY id")).toEqual(tasks);
    expect(Buffer.compare(Buffer.from(await h.blobs.get("a1")!.arrayBuffer()), big)).toBe(0);
    expect(h.blobs.has("old")).toBe(false);
    expect(db.all("SELECT * FROM ps_crud")).toEqual([]);
    expect(db.all("SELECT id, value FROM device_state ORDER BY id")).toEqual([{ id: "mode", value: "offline" }, { id: "owner", value: OWNER }]);
    expect([h.mode, h.owner]).toEqual(["offline", OWNER]);
  });

  it("brings encrypted rows back byte for byte", async () => {
    const data = Buffer.from(big.slice(0, 1_000_000)).toString("base64");
    db.insert("pages", { id: "p1", user_id: OWNER, title: "Secret", properties: '{"encrypted":true}' });
    db.insert("encryption_keys", { id: "k1", user_id: OWNER, purpose: "notes", wrapped_key: "a+/b==", kdf: '{ "salt": "c2FsdA==",  "algorithm": "argon2id" }', version: 1, created_at: "2026-12-30T00:00:00.000Z", updated_at: "2026-12-30T00:00:00.000Z" });
    db.insert("encrypted_items", { id: "e1", user_id: OWNER, item_type: "note", item_id: "p1", key_id: "k1", version: 1, data, created_at: "2026-12-30T00:00:00.000Z" });
    const read = () => [db.all("SELECT * FROM encryption_keys"), db.all("SELECT * FROM encrypted_items")];
    const before = read();
    await makeBackup(quiet);
    await fresh();
    await restoreBackup((await openBackup())!, quiet);
    expect(read()).toEqual(before);
  });

  it("changes nothing when a row can't be written", async () => {
    fill();
    await makeBackup(quiet);
    const backup = (await openBackup())!;
    await fresh();
    db.insert("tasks", { id: "mine", title: "Stays" });
    await db.execute("CREATE TRIGGER f BEFORE INSERT ON attachments BEGIN SELECT RAISE(ABORT, 'disk full'); END");
    await expect(restoreBackup(backup, quiet)).rejects.toThrow("disk full");
    expect(db.all("SELECT id FROM tasks")).toEqual([{ id: "mine" }]);
  });

  it("won't restore while sync is on", async () => {
    await makeBackup(quiet);
    const backup = (await openBackup())!;
    h.mode = "cloud";
    db.insert("tasks", { id: "mine" });
    await expect(restoreBackup(backup, quiet)).rejects.toThrow(/Turn off cloud sync/);
    expect(db.all("SELECT id FROM tasks")).toEqual([{ id: "mine" }]);
  });

  it("doesn't count a backup the user backed out of", async () => {
    h.saves = false;
    expect((await makeBackup(quiet)).saved).toBe(false);
    expect(lastBackup()).toBeNull();
  });
});

describe("readBackup", () => {
  const rows = Object.fromEntries(SYNCED_TABLES.map((t) => [t, []])) as unknown as DeviceRows;
  const good = JSON.parse(writeBackup({ createdAt: "2026-12-27T00:00:00Z", owner: OWNER, rows }));
  it("takes one from an older Dash without a table added since", () => {
    const tables = Object.fromEntries(Object.entries(good.tables).slice(1));
    expect(readBackup(JSON.stringify({ ...good, tables })).rows.pages).toEqual([]);
  });
  it("asks for a newer Dash only when an older one would drop rows", () => {
    const version = (extra: Partial<DeviceRows>) => {
      const text = writeBackup({ createdAt: "2026-12-27T00:00:00Z", owner: OWNER, rows: { ...rows, ...extra } });
      expect(readBackup(text).rows).toEqual({ ...rows, ...extra });
      return JSON.parse(text).version;
    };
    expect(version({ tasks: [{ id: "t" }] })).toBe(1);
    for (const table of ["folders", "encryption_keys", "encrypted_items"] as const) expect(version({ [table]: [{ id: "x" }] })).toBe(2);
  });
  it.each([
    ["{", /damaged/], ["null", /isn't a Dash/], ['{"app":"other","version":1}', /isn't a Dash/],
    [JSON.stringify({ ...good, version: 3 }), /newer Dash/], [JSON.stringify({ ...good, owner: "" }), /damaged/],
    [JSON.stringify({ ...good, tables: { tasks: [{ title: "no id" }] } }), /damaged/],
    [JSON.stringify({ ...good, tables: { tasks: [{ id: "a", title: {} }] } }), /damaged/],
  ])("refuses %s", (text, message) => expect(() => readBackup(text)).toThrow(message));
  it("says what is in it", () => {
    expect(describeRows(rows)).toBe("nothing");
    expect(describeRows({ ...rows, moods: [{ id: "m" }] })).toBe("a few items");
    expect(describeRows({ ...rows, tasks: [{ id: "a" }], pages: [{ id: "p", properties: "{}" }, { id: "j", properties: '{"kind":"journal"}' }] })).toBe("1 task and 1 note");
  });
});
