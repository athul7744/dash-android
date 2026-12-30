import { registerPlugin } from "@capacitor/core";

import { exportKey, fromBase64, importKey, toBase64 } from "@/lib/encryption/crypto";
import { whilePicking } from "@/lib/encryption/session";
import { IS_ANDROID_BUILD } from "@/lib/shared/storage-mode";

/**
 * Unlocking with a fingerprint or face on Android. The native side
 * (`KeyVaultPlugin.kt`) keeps a copy of the keys that only opens after a check.
 * On the web nothing here does anything.
 */

export type BiometricState = "ready" | "none-enrolled" | "unavailable";

interface KeyVaultPlugin {
  state(): Promise<{ state: BiometricState }>;
  has(options: { purpose: string }): Promise<{ has: boolean }>;
  forget(options: { purpose: string }): Promise<void>;
  /** `saved` is false when the user cancels. */
  remember(options: { purpose: string; keys: { id: string; key: string }[] }): Promise<{ saved: boolean }>;
  /** No keys when the user cancels. Fails with the code "gone" when the copy can't be opened any more. */
  recall(options: { purpose: string }): Promise<{ keys?: { id: string; key: string }[] } | undefined>;
  setScreenPrivate(options: { on: boolean }): Promise<void>;
}

const KeyVault = registerPlugin<KeyVaultPlugin>("DashKeyVault");

/** The phone's fingerprints or faces changed, so the stored copy is lost. The password still works. */
export class BiometricGoneError extends Error {
  constructor() {
    super("The fingerprints or faces on this phone changed. Use your password.");
    this.name = "BiometricGoneError";
  }
}

export async function biometricState(): Promise<BiometricState> {
  return IS_ANDROID_BUILD ? (await KeyVault.state()).state : "unavailable";
}

export async function hasRememberedKeys(purpose: string): Promise<boolean> {
  return IS_ANDROID_BUILD && (await KeyVault.has({ purpose })).has;
}

export async function forgetKeys(purpose: string): Promise<void> {
  if (IS_ANDROID_BUILD) await KeyVault.forget({ purpose });
}

/** Asks for a fingerprint, then stores the keys. If the user cancels, nothing changes: `hasRememberedKeys` tells. */
export async function rememberKeys(purpose: string, keys: ReadonlyMap<string, CryptoKey>): Promise<void> {
  if (!IS_ANDROID_BUILD) throw new Error("Only the Android app can unlock with a fingerprint");
  const list = await Promise.all(
    [...keys].map(async ([id, key]) => {
      const raw = await exportKey(key);
      const text = toBase64(raw);
      raw.fill(0);
      return { id, key: text };
    }),
  );
  // The prompt can make Android say Dash left the screen, which would lock it.
  await whilePicking(() => KeyVault.remember({ purpose, keys: list }));
}

/** Asks for a fingerprint and gives the stored keys. Null when the user cancels or picks "Use password". */
export async function recallKeys(purpose: string): Promise<Map<string, CryptoKey> | null> {
  if (!IS_ANDROID_BUILD) return null;
  try {
    const answer = await whilePicking(() => KeyVault.recall({ purpose }));
    if (!answer?.keys) return null;
    const keys = new Map<string, CryptoKey>();
    for (const { id, key } of answer.keys) {
      const raw = fromBase64(key);
      keys.set(id, await importKey(raw));
      raw.fill(0);
    }
    return keys;
  } catch (error) {
    if ((error as { code?: string }).code === "gone") throw new BiometricGoneError();
    throw error;
  }
}

/** Keeps the screen out of screenshots and the list of recent apps. */
export async function setScreenPrivate(on: boolean): Promise<void> {
  if (IS_ANDROID_BUILD) await KeyVault.setScreenPrivate({ on });
}
