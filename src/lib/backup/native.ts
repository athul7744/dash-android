import { registerPlugin } from "@capacitor/core";

/**
 * Backup files on Android (`BackupPlugin.java`). Google Drive offers itself in
 * Android's own file screen, so Dash needs no Google sign-in and sees no other
 * file there.
 */
interface BackupPlugin {
  /** Starts a new backup, in the app's own cache. */
  begin(): Promise<void>;
  /** Adds bytes to an entry. The entry starts when its name first appears. */
  write(options: { name: string; base64: string }): Promise<void>;
  /** Asks where to save it, and copies it there. False when the user backed out. */
  save(options: { fileName: string }): Promise<{ saved: boolean }>;
  /** Asks for a file to keep writing to, without asking again. Without `uri` the user backed out. */
  choosePlace(options: { fileName: string }): Promise<{ uri?: string; place?: string }>;
  /** Copies the new backup over the file chosen before. */
  saveTo(options: { uri: string }): Promise<void>;
  /** Gives up the right to write there. The file stays. */
  forgetPlace(options: { uri: string }): Promise<void>;
  /** Asks for a backup and unpacks it into the cache. Without `path` the user backed out. */
  open(): Promise<{ path?: string; files?: string[] }>;
  /** Deletes what the calls above left in the cache. */
  clear(): Promise<void>;
}

export const BackupFiles = registerPlugin<BackupPlugin>("Backup");
