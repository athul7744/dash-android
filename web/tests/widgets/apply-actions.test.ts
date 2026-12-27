/// <reference types="vitest/globals" />

/** Taps made on home-screen widgets, saved against a real SQLite. */

import type { TestDatabase } from "../tags/sqlite.helpers";

type Action = { key: string; value: boolean | number | null; at: number; from?: string };
const h = vi.hoisted(() => ({ db: {} as Record<string, unknown>, list: [] as Action[], logOccurrence: vi.fn(async () => "occurrence") }));
vi.mock("@/lib/powersync/db", () => ({ db: h.db }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: async () => "user-1" }));
vi.mock("@/lib/shared/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));
vi.mock("@/lib/events/events", async (original) => ({ ...(await original<object>()), logOccurrence: h.logOccurrence }));
vi.mock("@capacitor/core", () => ({
  registerPlugin: () => ({
    actions: async () => ({ actions: [...h.list] }),
    saved: async ({ key, at }: Action) => { h.list = h.list.filter((a) => a.key !== key || a.at !== at); },
  }),
}));

import { v5 as uuidv5 } from "uuid";

import { EVENTS_KEY } from "@/lib/events/events";
import { SYSTEM_PAGE_NAMESPACE, systemPageId } from "@/lib/notes/system-pages";
import { debouncedUpdate } from "@/lib/shared/debounced-update";
import { applyWidgetActions } from "@/lib/shared/widget";

import { openTestDatabase } from "../tags/sqlite.helpers";

let t: TestDatabase;
beforeEach(() => {
  t = openTestDatabase();
  Object.assign(h.db, t);
  h.list = [];
  h.logOccurrence.mockReset().mockResolvedValue("occurrence");
});

const AT = Date.parse("2026-01-02T03:04:05.000Z");
const add = (id: string, state: string, parent_id: string | null = null, title = id) => t.insert("tasks", { id, state, parent_id, title });
const states = () => t.all<{ id: string; state: string; completed_at: string | null }>("SELECT id, state, completed_at FROM tasks ORDER BY id").map((r) => [r.id, r.state, r.completed_at]);
const ratings = () => t.all<{ rating_date: string; score: number }>("SELECT rating_date, score FROM daily_ratings").map((r) => [r.rating_date, r.score]);

it("finishes a task and its open subtasks at the time of the tap", async () => {
  add("a", "pending"); add("b", "pending", "a"); add("c", "pending");
  h.list = [{ key: "task:a", value: true, at: AT }];
  await applyWidgetActions();
  const done = new Date(AT).toISOString();
  expect(states()).toEqual([["a", "completed", done], ["b", "completed", done], ["c", "pending", null]]);
  expect(h.list).toEqual([]);
});

it("logs the events a finished task links, once", async () => {
  const event = "11111111-1111-4111-8111-111111111111";
  add("a", "pending", null, `Run [[Gym|event:${event}]]`);
  h.list = [{ key: "task:a", value: true, at: AT }];
  await Promise.all([applyWidgetActions(), applyWidgetActions()]);
  expect(h.logOccurrence).toHaveBeenCalledTimes(1);
});

it("reopens a task", async () => {
  t.insert("tasks", { id: "a", state: "completed", completed_at: "2026-01-01T00:00:00.000Z" });
  h.list = [{ key: "task:a", value: false, at: AT }];
  await applyWidgetActions();
  expect(states()).toEqual([["a", "pending", null]]);
});

it("saves an edit still in memory first, and leaves trashed and missing tasks alone", async () => {
  add("a", "pending"); add("b", "trashed");
  debouncedUpdate("a", "state", "trashed");
  h.list = ["a", "b", "gone"].map((id) => ({ key: `task:${id}`, value: true, at: AT }));
  await applyWidgetActions();
  expect(states().map((s) => s[1])).toEqual(["trashed", "trashed"]);
  expect(h.list).toEqual([]);
});

it("sets, changes and clears a day's mood without a second row", async () => {
  const tap = async (value: number | null) => { h.list = [{ key: "mood:2026-01-02", value, at: AT }]; await applyWidgetActions(); return ratings(); };
  expect(await tap(4)).toEqual([["2026-01-02", 4]]);
  expect(await tap(2)).toEqual([["2026-01-02", 2]]);
  expect(await tap(null)).toEqual([]);
});

it("keeps a tap that could not be saved, and still saves the others", async () => {
  add("a", "pending"); add("b", "pending");
  const get = t.getOptional.bind(t);
  h.db.getOptional = async (sql: string, args: string[]) => { if (args[0] === "a") throw new Error("busy"); return get(sql, args); };
  h.list = [{ key: "task:a", value: true, at: AT }, { key: "task:b", value: true, at: AT }];
  await applyWidgetActions();
  expect(h.list.map((a) => a.key)).toEqual(["task:a"]);
  expect(states()[1][1]).toBe("completed");
});

it("makes an event's tasks that were ticked before they existed, and logs each when it was done", async () => {
  const event = "22222222-2222-4222-8222-222222222222";
  const page = systemPageId("user-1", "event", EVENTS_KEY);
  t.insert("blocks", { id: event, page_id: page, type: "event", content: JSON.stringify({ title: "Water plants", schedule: { freq: "interval", days: 1 }, daysBefore: 0 }) });
  const id = (day: string) => uuidv5(`${event}:${day}`, SYSTEM_PAGE_NAMESPACE);
  const tap = (day: string) => ({ key: `task:${id(day)}`, value: true, at: new Date(`${day}T10:00:00`).getTime(), from: `${event}/${day}` });
  let logged = 0;
  h.logOccurrence.mockImplementation((async (subjectId: string, { at }: { at: string }) => {
    t.insert("blocks", { id: `log-${logged++}`, type: "occurrence", content: JSON.stringify({ subjectId, at }) });
    return "occurrence";
  }) as never);
  h.list = [tap("2026-01-03"), tap("2026-01-02"), { ...tap("2026-01-04"), value: false }];
  await applyWidgetActions();
  const row = (day: string) => [id(day), "completed", new Date(`${day}T10:00:00`).toISOString()];
  expect(states()).toEqual([row("2026-01-02"), row("2026-01-03"), [id("2026-01-04"), "pending", null]].sort());
  expect(h.logOccurrence.mock.calls.map((call) => (call as unknown as [string, { at: string }])[1].at)).toEqual([row("2026-01-02")[2], row("2026-01-03")[2]]);
  expect(h.list).toEqual([]);
});
