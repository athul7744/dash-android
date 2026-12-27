/**
 * TEST BUILD ONLY. Remove before release.
 *
 * The Android test build signs in to the real project, so this decides what may
 * leave the phone: tasks whose title starts with `[DEMO]`, and later edits or
 * deletes of those same tasks. Everything else is dropped from the upload.
 */
export const DEMO_PREFIX = "[DEMO]";

interface GuardedOp {
  kind: "put" | "patch" | "delete";
  table: string;
  id: string;
  data: Record<string, unknown>;
}

/** Keeps demo task ops, stamps them with the signed-in user, and adds new ids to `demoIds`. */
export function demoOpsOnly<T extends GuardedOp>(ops: T[], demoIds: Set<string>, userId: string): T[] {
  return ops.flatMap((op) => {
    if (op.table !== "tasks") return [];
    if (op.kind === "put") {
      if (!String(op.data.title ?? "").startsWith(DEMO_PREFIX)) return [];
      demoIds.add(op.id);
      return [{ ...op, data: { ...op.data, user_id: userId } }];
    }
    if (!demoIds.has(op.id)) return [];
    // An offline row carries the device's own id, which the server would refuse.
    return "user_id" in op.data ? [{ ...op, data: { ...op.data, user_id: userId } }] : [op];
  });
}
