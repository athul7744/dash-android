/// <reference types="vitest/globals" />

/** When the daily backup runs, and when replacing the last one would lose something. */
const h = vi.hoisted(() => ({
  build: vi.fn(), missing: 0, restoreOpen: false, some: 1, mode: "offline", hasSynced: true,
  native: { choosePlace: vi.fn(), saveTo: vi.fn(async () => {}), forgetPlace: vi.fn(async () => {}) },
}));
vi.mock("@/lib/backup/native", () => ({ BackupFiles: h.native }));
vi.mock("@/lib/backup/backup", () => ({
  inTurn: (work: () => Promise<unknown>) => work(),
  isRestoreOpen: () => h.restoreOpen,
  buildBackup: async (_: unknown, save: (built: unknown) => Promise<unknown>) => { h.build(); return save({ createdAt: new Date().toISOString(), missing: h.missing }); },
}));
vi.mock("@/lib/powersync/db", () => ({ db: { getAll: async () => [{ some: h.some }], get currentStatus() { return { hasSynced: h.hasSynced }; } } }));
vi.mock("@/lib/shared/storage-mode", () => ({ storageMode: () => h.mode }));

import { chooseDailyPlace, parseDaily, retryDailyBackup, runDailyBackup, stopDailyBackup, storedDaily } from "@/lib/backup/daily";

const store = new Map<string, string>();
const now = () => parseDaily(storedDaily());
const at = (time: string) => vi.setSystemTime(new Date(time));
const failed = vi.fn();

beforeEach(async () => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  store.clear();
  Object.assign(h, { missing: 0, restoreOpen: false, some: 1, mode: "offline", hasSynced: true });
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubGlobal("window", { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) } });
  h.native.choosePlace.mockResolvedValue({ uri: "content://a", place: "Drive" });
  at("2026-12-27T09:00:00");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("saves when the place is chosen, then once each day", async () => {
  expect(await chooseDailyPlace()).toBe(true);
  expect(now()).toMatchObject({ uri: "content://a", place: "Drive", missing: 0 });
  at("2026-12-27T23:00:00");
  await runDailyBackup();
  expect(h.native.saveTo).toHaveBeenCalledTimes(1);
  at("2026-12-28T00:10:00");
  await runDailyBackup();
  expect(h.native.saveTo).toHaveBeenCalledTimes(2);
});

it("does nothing when it is off or no place was chosen", async () => {
  h.native.choosePlace.mockResolvedValue({});
  expect(await chooseDailyPlace()).toBe(false);
  await runDailyBackup();
  expect(h.build).not.toHaveBeenCalled();
});

it("tells of a failure once a day, keeps the last good time, and waits an hour", async () => {
  await chooseDailyPlace();
  const good = now()!.savedAt;
  h.native.saveTo.mockRejectedValue(new Error("gone"));
  at("2026-12-28T09:00:00");
  await runDailyBackup(failed);
  expect(now()).toMatchObject({ savedAt: good, failure: { reason: "gone" } });
  at("2026-12-28T09:30:00");
  await runDailyBackup(failed);
  expect(h.build).toHaveBeenCalledTimes(2);
  at("2026-12-28T10:30:00");
  await runDailyBackup(failed);
  expect(h.build).toHaveBeenCalledTimes(3);
  expect(failed).toHaveBeenCalledTimes(1);
  h.native.saveTo.mockResolvedValue();
  await retryDailyBackup();
  expect(now()!.failure).toBeUndefined();
});

it("leaves a failure with no one there to be told of for the next time Dash is open", async () => {
  await chooseDailyPlace();
  h.native.saveTo.mockRejectedValue(new Error("gone"));
  at("2026-12-28T09:00:00");
  await runDailyBackup();
  at("2026-12-28T10:30:00");
  await runDailyBackup(failed);
  expect(failed).toHaveBeenCalledTimes(1);
  h.native.saveTo.mockResolvedValue();
});

describe("never replaces a backup with less", () => {
  beforeEach(async () => { await chooseDailyPlace(); h.native.saveTo.mockClear(); at("2026-12-28T09:00:00"); });
  it.each([
    ["the device is empty", { some: 0 }],
    ["the account is still downloading", { mode: "cloud", hasSynced: false }],
    ["a restore waits for an answer", { restoreOpen: true }],
  ])("when %s", async (_, change) => {
    Object.assign(h, change);
    await runDailyBackup();
    expect(h.native.saveTo).not.toHaveBeenCalled();
    expect(now()!.failure).toBeUndefined();
  });
  it("when files only look missing because it is offline", async () => {
    h.missing = 2;
    vi.stubGlobal("navigator", { onLine: false });
    await runDailyBackup();
    expect(h.native.saveTo).not.toHaveBeenCalled();
    vi.stubGlobal("navigator", { onLine: true });
    await runDailyBackup();
    expect(now()!.missing).toBe(2);
  });
});

it("gives up the old place when it changes or is turned off, and stays off if a run was under way", async () => {
  await chooseDailyPlace();
  h.native.choosePlace.mockResolvedValue({ uri: "content://b", place: "this phone" });
  await chooseDailyPlace();
  expect(h.native.forgetPlace).toHaveBeenCalledWith({ uri: "content://a" });
  at("2026-12-28T09:00:00");
  h.native.saveTo.mockImplementationOnce(async () => { await stopDailyBackup(); });
  await runDailyBackup();
  expect(now()).toBeNull();
  expect(h.native.forgetPlace).toHaveBeenCalledWith({ uri: "content://b" });
});
