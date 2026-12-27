/// <reference types="vitest/globals" />

/** The switch's own SQL, on a real SQLite: all rows move, once each, or none do. */
import { openTestDatabase, type TestDatabase } from "../tags/sqlite.helpers";

const h = vi.hoisted(() => ({ db: null as unknown as Record<string, unknown>, remembered: [] as string[][], noSync: false, hasSynced: true, uploads: [] as string[], signedOut: 0, sessions: [] as unknown[], account: {} as Record<string, unknown>, owner: "11111111-1111-4111-8111-111111111111" }));
vi.mock("@/lib/powersync/db", () => ({ db: new Proxy({}, { get: (_t, key: string) => h.db[key] }), reconnectCloud: vi.fn(async () => {}) }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: async () => h.owner }));
vi.mock("@/lib/shared/storage-mode", () => ({ deviceOwnerId: () => h.owner, rememberStorage: (...args: string[]) => h.remembered.push(args) }));
vi.mock("@/lib/notes/editor/block-persister", () => ({ flushAllBlockDocumentPersisters: async () => {} }));
vi.mock("@/lib/shared/debounced-update", () => ({ flushAllUpdates: async () => {} }));
vi.mock("@/lib/storage/attachment-sync", () => ({ missingFiles: async () => [], fetchMissingFiles: async () => 0 }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { signOut: async () => { h.signedOut++; }, setSession: async (s: unknown) => { h.sessions.push(s); return { error: null }; } } }) }));
vi.mock("@/lib/powersync/SupabaseConnector", () => ({
  SupabaseConnector: class {
    async uploadData() {
      const [first] = await (h.db.getAll as (sql: string) => Promise<{ id: number; data: string }[]>)("SELECT * FROM ps_crud ORDER BY id LIMIT 1");
      if (first.data === "stuck") return;
      h.uploads.push(first.data);
      await (h.db.execute as (sql: string, p: unknown[]) => Promise<void>)("DELETE FROM ps_crud WHERE id = ?", [first.id]);
    }
  },
}));
vi.mock("@/lib/search/search-index", () => ({ resetSearchIndex: async () => {} }));
vi.mock("@/lib/cloud-switch/check-sync-server", () => ({ checkSyncServer: async () => { if (h.noSync) throw new Error("no sync"); } }));
vi.mock("@/lib/cloud-switch/account-rows", () => ({ readAccountRows: async () => h.account }));

import { applySwitch, previewSwitch, switchToOffline, type SwitchPreview, type SyncTarget } from "@/lib/cloud-switch/switch";
import { SYNCED_TABLES } from "@/lib/cloud-switch/merge-plan";
import { savedServer } from "@/lib/shared/server-config";
import { retryRejected, type RejectedUpload } from "@/lib/powersync/rejected-uploads";
import { addStarters } from "@/lib/tracker/starters";

const ACCOUNT = "22222222-2222-4222-8222-222222222222";
const OTHER = "33333333-3333-4333-8333-333333333333";
const empty = { total: 0, ...Object.fromEntries(SYNCED_TABLES.map((table) => [table, []])) };
const server = { supabaseUrl: "https://a.example", publishableKey: "k", powersyncUrl: "https://ps.example" };
const target = (id: string, extra: Partial<typeof server> = {}, current = false) =>
  ({ server: { ...server, ...extra }, account: { id, email: "" }, client: {}, session: { access_token: "t", refresh_token: "r" }, current }) as unknown as SyncTarget;
const switchToCloud = (id: string, preview: SwitchPreview, winner: "account" | "device") => applySwitch(target(id), preview, winner);
let db: TestDatabase;

beforeEach(async () => {
  db = openTestDatabase();
  await db.execute("CREATE TABLE ps_crud (id INTEGER PRIMARY KEY, data TEXT)");
  const store = new Map<string, string>();
  vi.stubGlobal("window", { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } });
  Object.assign(h, { uploads: [], signedOut: 0, sessions: [], hasSynced: true });
  h.db = { ...db, disconnect: async () => {}, get currentStatus() { return { hasSynced: h.hasSynced }; } };
  h.remembered = [];
  h.account = empty;
  h.owner = "11111111-1111-4111-8111-111111111111";
});

describe("switchToCloud", () => {
  it("moves every row and every column to the account, in more than one insert", async () => {
    for (let i = 0; i < 250; i++) db.insert("tasks", { id: `t${i}`, user_id: h.owner, title: `Task ${i}`, state: "pending" });
    await db.execute("INSERT INTO ps_crud (data) VALUES ('old edit')");
    const before = db.all<Record<string, unknown>>("SELECT * FROM tasks ORDER BY id");

    await switchToCloud(ACCOUNT, await previewSwitch(target(ACCOUNT)), "account");

    expect(db.all("SELECT * FROM tasks ORDER BY id")).toEqual(before.map((row) => ({ ...row, user_id: ACCOUNT })));
    expect(db.all("SELECT * FROM ps_crud")).toEqual([]);
    expect(h.remembered).toEqual([["cloud", ACCOUNT]]);
  });

  it("queues this device's rows but not the account's stand-ins", async () => {
    await db.execute("CREATE TRIGGER q AFTER INSERT ON tags BEGIN INSERT INTO ps_crud (data) VALUES (NEW.id); END");
    h.account = { ...empty, total: 1, tags: [{ id: "cloud", user_id: ACCOUNT, name: "Travel", color: "rose" }] };
    db.insert("tags", { id: "a", user_id: h.owner, name: "travel" });
    db.insert("tags", { id: "b", user_id: h.owner, name: "Home" });
    await switchToCloud(ACCOUNT, await previewSwitch(target(ACCOUNT)), "account");
    expect(db.all("SELECT id, color FROM tags ORDER BY id")).toEqual([{ id: "b", color: null }, { id: "cloud", color: "rose" }]);
    expect(db.all("SELECT data FROM ps_crud")).toEqual([{ data: "b" }]);
  });

  it("stops at the preview when PowerSync won't answer", async () => {
    h.noSync = true;
    await expect(previewSwitch(target(ACCOUNT))).rejects.toThrow("no sync");
    h.noSync = false;
  });

  it("changes nothing when a write fails half way", async () => {
    db.insert("tasks", { id: "t1", user_id: h.owner, title: "T" });
    const preview = await previewSwitch(target(ACCOUNT));
    h.db.writeTransaction = (run: (tx: unknown) => Promise<unknown>) =>
      db.writeTransaction((tx) => run({ ...tx, execute: async (sql: string, params: unknown[]) => { if (sql.startsWith("INSERT INTO tasks")) throw new Error("disk full"); return tx.execute(sql, params); } }));

    await expect(switchToCloud(ACCOUNT, preview, "account")).rejects.toThrow("disk full");
    expect(db.all("SELECT id, user_id FROM tasks")).toEqual([{ id: "t1", user_id: h.owner }]);
    expect(h.remembered).toEqual([]);
  });

  it("includes what was added after the preview", async () => {
    const preview = await previewSwitch(target(ACCOUNT));
    db.insert("tasks", { id: "late", user_id: h.owner, title: "Late" });
    await switchToCloud(ACCOUNT, preview, "account");
    expect(db.all("SELECT id, user_id FROM tasks")).toEqual([{ id: "late", user_id: ACCOUNT }]);
  });

  it("leaves rows and queued edits alone when sync is turned on again", async () => {
    await switchToCloud(ACCOUNT, await previewSwitch(target(ACCOUNT)), "account");
    h.owner = ACCOUNT;
    await switchToOffline();
    db.insert("tasks", { id: "t1", user_id: ACCOUNT, title: "Offline edit" });
    await db.execute("INSERT INTO ps_crud (data) VALUES ('t1')");

    const again = await previewSwitch(target(ACCOUNT));
    expect(again).toEqual({ kind: "same", waiting: 1, redownload: false });
    await switchToCloud(ACCOUNT, again, "account");
    expect(db.all("SELECT data FROM ps_crud")).toEqual([{ data: "t1" }]);
  });
});

describe("editing cloud sync", () => {
  beforeEach(async () => {
    db.insert("tasks", { id: "t1", user_id: h.owner, title: "T" });
    await switchToCloud(ACCOUNT, await previewSwitch(target(ACCOUNT)), "account");
    h.owner = ACCOUNT;
    Object.assign(h, { signedOut: 0, sessions: [] });
  });
  const edit = async (to: SyncTarget) => {
    const preview = await previewSwitch(to);
    await applySwitch(to, preview, "account");
    return preview;
  };

  it("saves a new key without touching the rows, the queue or the session", async () => {
    await db.execute("INSERT INTO ps_crud (data) VALUES ('edit')");
    await edit(target(ACCOUNT, { publishableKey: "new" }, true));
    expect(savedServer()?.publishableKey).toBe("new");
    expect(db.all("SELECT id FROM tasks")).toEqual([{ id: "t1" }]);
    expect(db.all("SELECT data FROM ps_crud")).toEqual([{ data: "edit" }]);
    expect([h.signedOut, h.sessions]).toEqual([0, []]);
  });

  it("uploads what waits before it clears for another PowerSync", async () => {
    await db.execute("INSERT INTO ps_crud (data) VALUES ('one'), ('two')");
    const preview = await edit(target(ACCOUNT, { powersyncUrl: "https://new.example" }, true));
    expect(preview).toEqual({ kind: "same", waiting: 2, redownload: true });
    expect(h.uploads).toEqual(["one", "two"]);
    expect(db.all("SELECT id FROM tasks")).toEqual([]);
    expect(savedServer()?.powersyncUrl).toBe("https://new.example");
  });

  it("clears nothing when a change can't upload", async () => {
    await db.execute("INSERT INTO ps_crud (data) VALUES ('stuck')");
    await expect(edit(target(ACCOUNT, { powersyncUrl: "https://new.example" }, true))).rejects.toThrow(/couldn't upload/);
    expect(db.all("SELECT id FROM tasks")).toEqual([{ id: "t1" }]);
    expect(savedServer()?.powersyncUrl).toBe(server.powersyncUrl);
  });

  it("moves everything to another account and leaves the old session", async () => {
    h.hasSynced = false;
    const preview = await edit(target(OTHER, { supabaseUrl: "https://b.example" }));
    expect(preview).toMatchObject({ kind: "merge", leaving: { waiting: 0, filesLeft: 0, incomplete: true } });
    expect(db.all("SELECT id, user_id FROM tasks")).toEqual([{ id: "t1", user_id: OTHER }]);
    expect(db.all("SELECT value FROM device_state WHERE id = 'account'")).toEqual([{ value: OTHER }]);
    expect([h.signedOut, h.sessions.length]).toEqual([1, 1]);
  });

  it("treats the same user id on another project as another account", async () => {
    expect((await previewSwitch(target(ACCOUNT, { supabaseUrl: "https://copy.example" }))).kind).toBe("merge");
  });
});

describe("addStarters", () => {
  it("gives each mood its own color", async () => {
    await addStarters();
    expect(db.all("SELECT color FROM moods ORDER BY value")).toEqual(["orange", "yellow", "lime", "emerald", "blue"].map((color) => ({ color })));
  });

  it("adds only what is missing, and nothing the second time", async () => {
    db.insert("activity_types", { id: "a", name: "coding" });
    db.insert("moods", { id: "m", value: 3, label: "Meh" });
    expect(await addStarters()).toEqual({ activities: 4, moods: 4 });
    expect(await addStarters()).toEqual({ activities: 0, moods: 0 });
    expect(db.all("SELECT label FROM moods WHERE value = 3")).toEqual([{ label: "Meh" }]);
  });
});

describe("retryRejected", () => {
  const item = (extra: Partial<RejectedUpload>): RejectedUpload => ({ id: "r1", table_name: "pages", row_id: "p1", kind: "put", data: "{}", reason: "", created_at: "", ...extra });
  const retry = async (extra: Partial<RejectedUpload>) => {
    db.insert("rejected_uploads", { id: "r1" });
    await retryRejected(h.db as unknown as Parameters<typeof retryRejected>[0], item(extra));
    expect(db.all("SELECT id FROM rejected_uploads")).toEqual([]);
  };

  it("brings back a row the download removed, with its JSON as text", async () => {
    await retry({ data: '{"id":"p1","title":"Ideas","properties":{"kind":"note"}}' });
    expect(db.all("SELECT id, title, properties FROM pages")).toEqual([{ id: "p1", title: "Ideas", properties: '{"kind":"note"}' }]);
  });

  it("repeats an edit and a delete", async () => {
    db.insert("pages", { id: "p1", title: "Old" });
    await retry({ kind: "patch", data: '{"id":"p1","title":"New"}' });
    expect(db.all("SELECT title FROM pages")).toEqual([{ title: "New" }]);
    await retry({ kind: "delete" });
    expect(db.all("SELECT id FROM pages")).toEqual([]);
  });
});
