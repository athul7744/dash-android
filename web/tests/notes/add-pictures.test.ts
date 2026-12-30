/// <reference types="vitest/globals" />

/** Shared pictures land at the end of a note, each file's row after the block it hangs on. */

import { LexoRank } from "lexorank";

import { openTestDatabase } from "../tags/sqlite.helpers";

const store = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof openTestDatabase>, order: [] as string[], removed: [] as string[] }));
vi.mock("@/lib/powersync/db", () => ({
  get db() {
    return {
      ...store.db,
      execute: async (sql: string, params?: unknown[]) => {
        const table = /INSERT INTO (\w+)/.exec(sql)?.[1];
        if (table) store.order.push(table);
        return store.db.execute(sql, params);
      },
    };
  },
}));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: async () => "u1" }));
vi.mock("@/lib/storage/local-blob-store", () => ({ put: vi.fn(async () => {}), remove: vi.fn(async (id: string) => void store.removed.push(id)) }));
vi.mock("@/lib/storage/blob-preview", () => ({ dropBlobPreview: vi.fn(), primeBlobPreview: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

import { addPicturesToNote } from "@/lib/notes/add-pictures";

const picture = (name: string, type = "image/png") => new File(["x"], name, { type });
const blocks = (pageId: string) => store.db.getAllSync<{ id: string; content: string }>("SELECT id, content FROM blocks WHERE page_id = ? ORDER BY sort_rank", [pageId]);

beforeEach(() => {
  store.db = openTestDatabase();
  store.order = [];
  store.removed = [];
});

it("makes a new note of words and pictures", async () => {
  const id = await addPicturesToNote({ title: "Beach" }, [picture("a.png"), picture("b.png")], "At noon");
  expect(store.db.getAllSync<{ title: string }>("SELECT title FROM pages")).toEqual([{ title: "Beach" }]);
  const rows = blocks(id);
  const files = store.db.getAllSync<{ id: string; block_id: string; file_name: string }>("SELECT id, block_id, file_name FROM attachments ORDER BY file_name");
  expect(rows).toHaveLength(3);
  expect(rows[0].content).toContain("At noon");
  expect(files.map((f) => f.block_id)).toEqual([rows[1].id, rows[2].id]);
  expect(rows[1].content).toContain(files[0].id);
  expect(store.order).toEqual(["pages", "blocks", "attachments", "attachments"]);
});

it("adds to the end of a note, and changes nothing else in it", async () => {
  store.db.insert("pages", { id: "p", title: "Trip", properties: "{}" });
  store.db.insert("blocks", { id: "first", page_id: "p", type: "text", content: "{}", sort_rank: LexoRank.middle().format() });
  store.db.insert("blocks", { id: "last", page_id: "p", type: "task", content: "{}", sort_rank: LexoRank.middle().genNext().format() });
  expect(await addPicturesToNote({ id: "p" }, [picture("a.png")], " ")).toBe("p");
  const rows = blocks("p");
  expect(rows.map((r) => r.id).slice(0, 2)).toEqual(["first", "last"]);
  expect(rows).toHaveLength(3);
});

it("leaves nothing behind when one file can't be kept", async () => {
  await expect(addPicturesToNote({ title: "Beach" }, [picture("a.png"), picture("b.zip", "application/zip")], "")).rejects.toThrow();
  expect(store.order).toEqual([]);
  expect(store.removed).toHaveLength(1);
});

it("refuses a locked note before it keeps a byte", async () => {
  const { put } = await import("@/lib/storage/local-blob-store");
  vi.mocked(put).mockClear();
  store.db.insert("pages", { id: "p", title: "Trip", properties: '{"encrypted":true}' });
  await expect(addPicturesToNote({ id: "p" }, [picture("a.png")], "words")).rejects.toThrow("locked");
  expect(put).not.toHaveBeenCalled();
  expect(blocks("p")).toEqual([]);
});
