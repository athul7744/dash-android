/// <reference types="vitest/globals" />

/** Reading the account: past the API's page limit, and never a write. */
vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: vi.fn() }));
import type { SupabaseClient } from "@supabase/supabase-js";

const h = { tables: {} as Record<string, Record<string, unknown>[]>, fail: "", missing: "", limit: 1000 };
const client = {
  from: (table: string) => {
    let rows = h.tables[table] ?? [];
    let head = false;
    const total = rows.length;
    const error = h.fail === table ? { message: "permission denied" } : h.missing === table ? { code: "PGRST205", message: "no such table" } : null;
    // Only reads exist here, so any write would throw.
    const query = {
      select: (_columns: string, options?: { head?: boolean }) => { head = Boolean(options?.head); return query; },
      order: () => query,
      range: (from: number, to: number) => { rows = rows.slice(from, Math.min(to + 1, from + h.limit)); return query; },
      then: (done: (r: unknown) => unknown) => Promise.resolve(done(error ? { data: null, error, count: null } : { data: head ? null : rows, error: null, count: total })),
    };
    return query;
  },
} as unknown as SupabaseClient;

import { readAccountRows } from "@/lib/cloud-switch/account-rows";
import { SYNCED_TABLES, type DeviceRows } from "@/lib/cloud-switch/merge-plan";

const device = (rows: Record<string, unknown[]>) => Object.fromEntries(SYNCED_TABLES.map((t) => [t, rows[t] ?? []])) as unknown as DeviceRows;
const some = device({ tags: [{ id: "x", name: "n" }] });

beforeEach(() => { h.tables = {}; h.fail = ""; h.missing = ""; h.limit = 1000; });

describe("readAccountRows", () => {
  it.each([1000, 400])("reads everything when the project sends %i rows at a time", async (limit) => {
    h.limit = limit;
    h.tables.tags = Array.from({ length: 2300 }, (_, i) => ({ id: `t${i}`, name: `n${i}` }));
    const account = await readAccountRows(client, some);
    expect(account.tags).toHaveLength(2300);
    expect(account.total).toBe(2300);
  });

  it("keeps JSON as text, as this device does", async () => {
    h.tables.pages = [{ id: "p", properties: { a: 1 } }];
    expect((await readAccountRows(client, some)).pages[0].properties).toBe('{"a":1}');
  });

  it("only counts for an empty device", async () => {
    h.tables.tags = [{ id: "t", name: "n" }];
    expect(await readAccountRows(client, device({}))).toMatchObject({ total: 1, tags: [] });
  });

  it("does without a table the project doesn't have yet, unless there is something to put in it", async () => {
    h.missing = "folders";
    expect((await readAccountRows(client, some)).folders).toEqual([]);
    await expect(readAccountRows(client, device({ folders: [{ id: "f" }] }))).rejects.toThrow("needs an update");
  });

  it.each([some, device({})])("fails rather than calling an unreadable account empty", async (rows) => {
    h.fail = "moods";
    await expect(readAccountRows(client, rows)).rejects.toThrow("permission denied");
  });
});
