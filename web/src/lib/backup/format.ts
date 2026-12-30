import { SYNCED_TABLES, type DeviceRows, type Row } from "@/lib/cloud-switch/merge-plan";

/**
 * A backup is a zip: `dash.json` with every row, and `files/<attachment id>` with
 * the bytes this device held. Raise the version when an older Dash would restore
 * a new backup wrongly.
 */
const VERSION = 2;
/** Tables that a Dash reading only version 1 would drop without a word. */
const SINCE_VERSION_2 = ["encryption_keys", "encrypted_items", "folders"] as const;
export const DATA_ENTRY = "dash.json";
export const fileEntry = (id: string) => `files/${id}`;

export interface Backup {
  createdAt: string;
  /** Whose rows these are: system pages take their ids from it. */
  owner: string;
  rows: DeviceRows;
}

export function writeBackup({ createdAt, owner, rows }: Backup): string {
  // Without such rows an older Dash can still read it.
  const version = SINCE_VERSION_2.some((table) => rows[table].length > 0) ? 2 : 1;
  return JSON.stringify({ app: "dash", version, createdAt, owner, tables: rows });
}

const isRow = (row: unknown): row is Row =>
  typeof row === "object" && row !== null && typeof (row as Row).id === "string" &&
  Object.values(row).every((value) => value === null || typeof value === "string" || typeof value === "number");

/** Reads a backup back, or throws a message for the user. Nothing in it is trusted. */
export function readBackup(text: string): Backup {
  let data: { app?: unknown; version?: unknown; createdAt?: unknown; owner?: unknown; tables?: Record<string, unknown> } | null;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("This backup is damaged.");
  }
  if (data?.app !== "dash" || typeof data.version !== "number") throw new Error("This isn't a Dash backup.");
  if (data.version > VERSION) throw new Error("A newer Dash made this backup. Update the app, then try again.");
  const { createdAt, owner, tables } = data;
  if (typeof createdAt !== "string" || typeof owner !== "string" || !owner || !tables) throw new Error("This backup is damaged.");
  const rows = {} as DeviceRows;
  for (const table of SYNCED_TABLES) {
    const list = tables[table] ?? [];
    if (!Array.isArray(list) || !list.every(isRow)) throw new Error("This backup is damaged.");
    rows[table] = list;
  }
  return { createdAt, owner, rows };
}

/** What a set of rows holds, in the user's words: "3 tasks, 1 note and 2 files". */
export function describeRows(rows: DeviceRows): string {
  const isNote = (page: Row) => {
    try {
      return !(JSON.parse(String(page.properties ?? "{}")) as { kind?: string }).kind;
    } catch {
      return true;
    }
  };
  const parts = ([
    [rows.tasks.length, "task"],
    [rows.pages.filter((page) => !page.deleted_at && isNote(page)).length, "note"],
    [rows.time_logs.length, "logged hour"],
    [rows.daily_ratings.length, "day rating"],
    [rows.attachments.length, "file"],
  ] as [number, string][]).flatMap(([n, name]) => (n ? [`${n.toLocaleString("en")} ${name}${n === 1 ? "" : "s"}`] : []));
  if (parts.length === 0) return SYNCED_TABLES.some((table) => rows[table].length > 0) ? "a few items" : "nothing";
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}
