import { describe, expect, it } from "vitest";

import { demoOpsOnly } from "@/lib/powersync/demo-guard";

const op = (kind: "put" | "patch" | "delete", table: string, id: string, data: Record<string, unknown> = {}) => ({ kind, table, id, data });

describe("demoOpsOnly", () => {
  it("keeps demo tasks and gives them the signed-in user", () => {
    const ids = new Set<string>();
    const kept = demoOpsOnly([op("put", "tasks", "a", { title: "[DEMO] one", user_id: "device" })], ids, "real");
    expect(kept).toEqual([op("put", "tasks", "a", { title: "[DEMO] one", user_id: "real" })]);
    expect(ids.has("a")).toBe(true);
  });

  it("follows a demo task through its edits and delete", () => {
    const ids = new Set(["a"]);
    const ops = [op("patch", "tasks", "a", { state: "completed" }), op("delete", "tasks", "a")];
    expect(demoOpsOnly(ops, ids, "real")).toEqual(ops);
  });

  it("drops real tasks and every other table", () => {
    const ops = [
      op("put", "tasks", "b", { title: "Pay rent" }),
      op("patch", "tasks", "b", { title: "[DEMO] renamed" }),
      op("delete", "tasks", "b"),
      op("put", "moods", "a", { title: "[DEMO] mood" }),
      op("delete", "blocks", "a"),
    ];
    expect(demoOpsOnly(ops, new Set(["a"]), "real")).toEqual([]);
  });
});
