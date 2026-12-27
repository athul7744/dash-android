/**
 * Where this device keeps its data.
 *
 * Both modes read and write the same local tables; `cloud` also connects
 * PowerSync. The web app is always `cloud`. The Android app starts `offline`,
 * under an id made on the device, and never needs a sign-in until the user turns
 * cloud sync on (`src/lib/cloud-switch/`).
 *
 * The answer is needed before the database is open, so it is kept in local
 * storage. The database holds the same two values (`device_state`), written in
 * the transaction that moves the rows, and `initLocal` copies them here: a
 * switch cut short can't leave the two disagreeing.
 */
export type StorageMode = "offline" | "cloud";

export const IS_ANDROID_BUILD = process.env.NEXT_PUBLIC_BUILD_TARGET === "android";

/** A build for trying sync against a real account: only `[DEMO]` tasks may leave the device. */
export const IS_DEMO_GUARDED = process.env.NEXT_PUBLIC_DEMO_GUARD === "1";

const MODE_KEY = "storage-mode";
const OWNER_KEY = "local-user-id";

export function storageMode(): StorageMode {
  if (!IS_ANDROID_BUILD) return "cloud";
  if (typeof window === "undefined") return "offline";
  return window.localStorage.getItem(MODE_KEY) === "cloud" ? "cloud" : "offline";
}

/** The id that owns this device's rows: one made here, or the account's once it has synced. */
export function deviceOwnerId(): string {
  const saved = window.localStorage.getItem(OWNER_KEY);
  if (saved) return saved;
  const id = crypto.randomUUID();
  window.localStorage.setItem(OWNER_KEY, id);
  return id;
}

export function rememberStorage(mode: StorageMode, ownerId: string): void {
  window.localStorage.setItem(MODE_KEY, mode);
  window.localStorage.setItem(OWNER_KEY, ownerId);
}
