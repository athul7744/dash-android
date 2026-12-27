/// <reference types="vitest/globals" />

/** The order of work with no screen, and when it must keep out of the way. */

const { h, step } = vi.hoisted(() => {
  const h = { calls: [] as string[], mode: "cloud", signedIn: true, waiting: 1, db: { connected: false, currentStatus: {} as Record<string, unknown>, getUploadQueueStats: async () => ({ count: 0 }) } };
  return { h, step: (name: string, then = () => {}) => async () => { h.calls.push(name); then(); } };
});
vi.mock("@/lib/shared/widget", () => ({ applyWidgetActions: step("taps"), DashWidget: {} }));
vi.mock("@/lib/events/materialize", () => ({ materializeDueEvents: step("events", () => { h.waiting = 1; }) }));
vi.mock("@/lib/shared/debounced-update", () => ({ flushAllUpdates: step("flush") }));
vi.mock("@/lib/storage/attachment-sync", () => ({ syncAttachmentsAfterSync: step("files") }));
vi.mock("@/lib/backup/daily", () => ({ runDailyBackup: step("backup"), onDailyBackupChange: () => {}, storedDaily: () => null }));
vi.mock("@/lib/shared/storage-mode", () => ({ IS_ANDROID_BUILD: true, storageMode: () => h.mode }));
vi.mock("@/lib/powersync/db", () => {
  const connect = (name: string) => step(name, () => {
    if (!h.signedIn) return;
    h.db.connected = true;
    h.db.currentStatus = { connected: true, lastSyncedAt: new Date() };
  });
  return { db: h.db, connectCloud: connect("connect"), reconnectCloud: connect("reconnect") };
});

import { runBackgroundWork } from "@/lib/shared/background";

const at = (path: string, visibility: string) => {
  window.history.replaceState(null, "", path);
  Object.defineProperty(document, "visibilityState", { configurable: true, value: visibility });
};
beforeEach(() => {
  document.body.innerHTML = "";
  Object.assign(h, { calls: [], mode: "cloud", signedIn: true, waiting: 1 });
  Object.assign(h.db, { connected: false, currentStatus: {}, getUploadQueueStats: async () => { h.calls.push(`waiting ${h.waiting}`); return { count: h.waiting-- }; } });
  at("/background", "visible");
});

it("saves taps, syncs, adds event tasks, then uploads and backs up", async () => {
  await runBackgroundWork();
  expect(h.calls).toEqual(["taps", "connect", "waiting 1", "waiting 0", "events", "flush", "files", "waiting 1", "waiting 0", "backup"]);
});

it("reconnects when Dash's own page does the work", async () => {
  at("/tasks", "hidden");
  await runBackgroundWork();
  expect(h.calls).toContain("reconnect");
});

it("doesn't wait for a sync it can't have", async () => {
  h.signedIn = false;
  await runBackgroundWork();
  expect(h.calls).toEqual(["taps", "connect", "events", "flush", "backup"]);
  h.calls = [];
  h.mode = "offline";
  await runBackgroundWork();
  expect(h.calls).toEqual(["taps", "events", "flush", "backup"]);
});

it("does nothing while Dash is on screen or a dialog is open", async () => {
  at("/", "visible");
  await runBackgroundWork();
  at("/", "hidden");
  document.body.innerHTML = '<div role="dialog"></div>';
  await runBackgroundWork();
  expect(h.calls).toEqual([]);
});
