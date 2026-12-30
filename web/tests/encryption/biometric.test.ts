/// <reference types="vitest/globals" />

/** The web half of the fingerprint unlock, against a stand-in for the native plugin. */
const h = vi.hoisted(() => ({
  build: { IS_ANDROID_BUILD: true },
  picking: false,
  vault: { state: vi.fn(), has: vi.fn(), forget: vi.fn(), remember: vi.fn(), recall: vi.fn(), setScreenPrivate: vi.fn() },
  raws: [] as Uint8Array[],
}));
vi.mock("@capacitor/core", () => ({ registerPlugin: () => h.vault }));
vi.mock("@/lib/shared/storage-mode", () => ({
  get IS_ANDROID_BUILD() {
    return h.build.IS_ANDROID_BUILD;
  },
}));
vi.mock("@/lib/encryption/session", () => ({
  whilePicking: async (run: () => Promise<unknown>) => {
    h.picking = true;
    try {
      return await run();
    } finally {
      h.picking = false;
    }
  },
}));
// A key is just its bytes here, and every raw copy handed out is kept, to see that it is wiped.
vi.mock("@/lib/encryption/crypto", () => {
  const keep = (raw: Uint8Array) => (h.raws.push(raw), raw);
  return {
    exportKey: async (key: { bytes: number[] }) => keep(Uint8Array.from(key.bytes)),
    importKey: async (raw: Uint8Array) => ({ bytes: [...raw] }),
    toBase64: (raw: Uint8Array) => Buffer.from(raw).toString("base64"),
    fromBase64: (text: string) => keep(new Uint8Array(Buffer.from(text, "base64"))),
  };
});

import { BiometricGoneError, biometricState, forgetKeys, hasRememberedKeys, recallKeys, rememberKeys, setScreenPrivate } from "@/lib/encryption/biometric";

const key = (...bytes: number[]) => ({ bytes }) as unknown as CryptoKey;
const wiped = () => h.raws.length > 0 && h.raws.every((raw) => raw.every((byte) => byte === 0));

beforeEach(() => {
  h.build.IS_ANDROID_BUILD = true;
  h.raws.length = 0;
  Object.values(h.vault).forEach((fn) => fn.mockReset());
});

it("stores every key and gets the same ones back, prompting as a picker and wiping the raw bytes", async () => {
  let stored: unknown;
  h.vault.remember.mockImplementation(async (options) => {
    expect(h.picking).toBe(true);
    stored = options.keys;
    return { saved: true };
  });
  h.vault.recall.mockImplementation(async () => {
    expect(h.picking).toBe(true);
    return { keys: stored };
  });
  const keys = new Map([["a", key(1, 2, 255)], ["b", key(4, 5, 6)]]);
  await rememberKeys("things", keys);
  expect(h.vault.remember.mock.calls[0][0]).toEqual({ purpose: "things", keys: [{ id: "a", key: "AQL/" }, { id: "b", key: "BAUG" }] });
  expect(wiped()).toBe(true);
  h.raws.length = 0;
  expect(await recallKeys("things")).toEqual(keys);
  expect(wiped()).toBe(true);
  expect(h.picking).toBe(false);
});

it("takes cancelling as no failure", async () => {
  h.vault.remember.mockResolvedValue({ saved: false });
  await expect(rememberKeys("things", new Map([["a", key(1)]]))).resolves.toBeUndefined();
  h.vault.recall.mockResolvedValueOnce(undefined).mockResolvedValueOnce({});
  expect(await recallKeys("things")).toBeNull();
  expect(await recallKeys("things")).toBeNull();
});

it("says when the stored copy is gone, and passes other failures on", async () => {
  h.vault.recall.mockRejectedValueOnce(Object.assign(new Error("changed"), { code: "gone" }));
  await expect(recallKeys("things")).rejects.toBeInstanceOf(BiometricGoneError);
  const lockout = Object.assign(new Error("Too many tries"), { code: "lockout" });
  h.vault.recall.mockRejectedValueOnce(lockout);
  await expect(recallKeys("things")).rejects.toBe(lockout);
});

it("asks the phone for the rest", async () => {
  h.vault.state.mockResolvedValue({ state: "none-enrolled" });
  h.vault.has.mockResolvedValue({ has: true });
  expect(await biometricState()).toBe("none-enrolled");
  expect(await hasRememberedKeys("things")).toBe(true);
  await forgetKeys("things");
  expect(h.vault.forget).toHaveBeenCalledWith({ purpose: "things" });
  await setScreenPrivate(false);
  expect(h.vault.setScreenPrivate).toHaveBeenCalledWith({ on: false });
});

it("never reaches for the phone on the web", async () => {
  h.build.IS_ANDROID_BUILD = false;
  expect(await biometricState()).toBe("unavailable");
  expect(await hasRememberedKeys("things")).toBe(false);
  expect(await recallKeys("things")).toBeNull();
  await forgetKeys("things");
  await setScreenPrivate(true);
  await expect(rememberKeys("things", new Map([["a", key(1)]]))).rejects.toThrow("Android");
  for (const fn of Object.values(h.vault)) expect(fn).not.toHaveBeenCalled();
});
