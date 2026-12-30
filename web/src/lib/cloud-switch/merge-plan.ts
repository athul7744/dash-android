import { LexoRank } from "lexorank";
import { v5 as uuidv5 } from "uuid";

import { EDGE_ID_NAMESPACE } from "@/lib/links/links";
import { systemPageId, type SystemPageKind } from "@/lib/notes/system-pages";
import { TAG_LINK_NAMESPACE } from "@/lib/tags/entity-tags";

/**
 * Works out what moving this device's rows into a cloud account does, without
 * touching either side. The preview and the switch itself both run it, so what
 * the user is shown is what happens.
 *
 * The account's rows win unless the user picked `device`. Five things need care:
 *   - A row can be in both under one id, after a restored backup or a move to a
 *     copy of the same project. It stays one row.
 *   - Rows the server allows once per account (an activity's name, a mood's
 *     value, a day's rating, an hour) are matched by that key, not by id.
 *   - System pages (journal, bookmarks, quotes, events, highlights) take their id
 *     from the user's id, so theirs changes, and so does every mention of it.
 *   - Edge and tag-link ids are made from the ids they join, so they are remade.
 *   - Encrypted text can't be read here, so none is ever left out. A note locked on
 *     one side only stays locked, or nothing would show that it holds that text.
 */

export type Value = string | number | null;
export type Row = { id: string } & Record<string, Value>;

/** Parents before the rows that point at them. */
export const SYNCED_TABLES = [
  "encryption_keys", "encrypted_items",
  "folders", "pages", "blocks", "tags", "tasks", "entity_tags", "edges", "attachments",
  "activity_types", "moods", "daily_ratings", "time_logs", "property_definitions",
] as const;
export type SyncedTable = (typeof SYNCED_TABLES)[number];
export type DeviceRows = Record<SyncedTable, Row[]>;

/** Everything the account holds. The tables are left empty when this device has nothing to meet them. */
export type AccountRows = DeviceRows & {
  /** Rows the account holds, all tables together. */
  total: number;
};

/** Whose value stays when both have a different one for the same day or hour. */
export type Winner = "account" | "device";

export interface MergeSummary {
  /** Rows on this device before the switch. */
  onDevice: number;
  /** Rows that will upload, by what the user calls them. */
  uploads: { tasks: number; notes: number; items: number; journalDays: number; hours: number; ratings: number; files: number; tags: number; activities: number; moods: number; properties: number };
  /** In both already, so they become one. */
  joined: { tags: string[]; activities: string[]; moods: number; properties: string[] };
  /** Different values for the same day, hour or item: the user's choice decides. */
  conflicts: { ratings: number; hours: number; items: number };
  /** Days written on in both. Both entries stay, one under the other. */
  sharedJournalDays: number;
  /** This device's names for moods the account calls something else. */
  renamedMoods: { from: string; to: string }[];
  /** Notes whose title the account already uses, so this device's gets a suffix. */
  renamedNotes: string[];
}

export interface MergePlan {
  /** This device's rows, to upload. */
  rows: DeviceRows;
  /**
   * The account's own rows that stand in for this device's. Written here without
   * uploading, so a tag or a mood isn't missing until the first download, or for
   * good if sync is turned off before it.
   */
  standIns: DeviceRows;
  summary: MergeSummary;
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const key = (value: Value | undefined) => String(value ?? "").trim().toLowerCase();

function parse(value: unknown): Record<string, unknown> {
  if (typeof value !== "string") return (value as Record<string, unknown>) ?? {};
  try {
    return (JSON.parse(value) as Record<string, unknown>) ?? {};
  } catch {
    return {};
  }
}

/** Hours are stored without a zone and mean UTC; the server sends one back. */
export function hourKey(timestamp: Value | undefined): number {
  const text = String(timestamp ?? "").replace(" ", "T");
  return Date.parse(/(z|[+-]\d\d:?\d\d)$/i.test(text) ? text : `${text}Z`);
}

function systemPage(page: Row): { kind: SystemPageKind; key: string } | null {
  const { kind, key } = parse(page.properties);
  return typeof kind === "string" && typeof key === "string" ? { kind: kind as SystemPageKind, key } : null;
}

const isLocked = (page: Row) => parse(page.properties).encrypted === true;

function parseRank(rank: string): LexoRank {
  try {
    return LexoRank.parse(rank);
  } catch {
    return LexoRank.middle();
  }
}

/** An empty first paragraph, which a feature's page gets when it is made. */
function isStarterBlock(block: Row): boolean {
  if (block.type !== "text") return false;
  const { content } = parse(block.content);
  return Array.isArray(content) && content.length === 0;
}

/** True when the account's property can stand in for this device's without losing an option. */
function coversOptions(device: unknown, account: unknown): boolean {
  const options = (config: unknown) => (parse(config).options as string[] | undefined) ?? [];
  const known = new Set(options(account));
  return options(device).every((option) => known.has(option));
}

/** Set by whichever side wrote last, so a difference here is not an edit. */
const BOOKKEEPING = new Set(["user_id", "created_at", "updated_at", "sync_state"]);

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, sortKeys(v)]));
}

/** One spelling for a value: the server sends JSON keys, times and booleans back differently. */
function plain(value: unknown): unknown {
  if (value === undefined || value === "") return null;
  if (typeof value === "boolean") return Number(value);
  if (typeof value !== "string") return value;
  if (/^\d{4}-\d\d-\d\d[T ]\d\d:/.test(value)) return hourKey(value);
  if (!/^[[{]/.test(value)) return value;
  try {
    return JSON.stringify(sortKeys(JSON.parse(value)));
  } catch {
    return value;
  }
}

function sameContent(device: Row, account: Row): boolean {
  return Object.keys(device).every((column) => BOOKKEEPING.has(column) || plain(device[column]) === plain(account[column]));
}

/** Every folder after the one it is in. A loop, which two devices can make between them, goes last. */
function parentsFirst(folders: Row[]): Row[] {
  const waiting = new Map(folders.map((folder) => [folder.id, folder]));
  const ordered: Row[] = [];
  for (let before = -1; before !== waiting.size; ) {
    before = waiting.size;
    for (const folder of [...waiting.values()]) {
      if (waiting.has(String(folder.parent_id ?? ""))) continue;
      ordered.push(folder);
      waiting.delete(folder.id);
    }
  }
  return [...ordered, ...waiting.values()];
}

export function planMerge(device: DeviceRows, account: AccountRows, ids: { from: string; to: string }, winner: Winner): MergePlan {
  const swap = new Map<string, string>([[ids.from.toLowerCase(), ids.to]]);
  const joined: MergeSummary["joined"] = { tags: [], activities: [], moods: 0, properties: [] };
  const conflicts = { ratings: 0, hours: 0, items: 0 };
  const renamedMoods: MergeSummary["renamedMoods"] = [];
  const renamedNotes: string[] = [];
  let sharedJournalDays = 0;
  const standIns = Object.fromEntries(SYNCED_TABLES.map((table) => [table, new Map<string, Row>()])) as Record<SyncedTable, Map<string, Row>>;
  const standIn = (table: SyncedTable, row: Row | undefined) => row && standIns[table].set(row.id, row);

  /** A row with every id that changed rewritten, wherever it is written. */
  const rewrite = (row: Row): Row => {
    const next: Row = { ...row };
    for (const [column, value] of Object.entries(row)) {
      if (typeof value === "string") next[column] = value.replace(UUID, (id) => swap.get(id.toLowerCase()) ?? id);
    }
    next.user_id = ids.to;
    return next;
  };

  const accountById = Object.fromEntries(SYNCED_TABLES.map((table) => [table, new Map(account[table].map((row) => [row.id, row]))])) as Record<SyncedTable, Map<string, Row>>;
  /** Rows in both under one id, where this device's version stays. */
  const kept = { encryption_keys: [] as Row[], folders: [] as Row[], pages: [] as Row[], blocks: [] as Row[], tasks: [] as Row[] };
  /** Takes out the rows the account has too, and says which of the two stays. */
  const onlyHere = (table: keyof typeof kept, rows: Row[]): Row[] =>
    rows.filter((row) => {
      const known = accountById[table].get(row.id);
      if (!known) return true;
      const same = sameContent(rewrite(row), known);
      if (!same) conflicts.items++;
      if (same || winner === "account") standIn(table, known);
      else kept[table].push(row);
      return false;
    });

  // ── Encrypted text and its keys ──────────────────────────────────────────
  // One key under two passwords is the user's choice. Keys made apart both stay,
  // each with the text it opens.
  const keys = onlyHere("encryption_keys", device.encryption_keys);
  // The account's keys are here at once, so the app doesn't offer to make another.
  for (const known of account.encryption_keys) if (!kept.encryption_keys.some((row) => row.id === known.id)) standIn("encryption_keys", known);
  // A row never changes once made, so one id is one text.
  const encryptedItems = device.encrypted_items.filter((row) => !accountById.encrypted_items.has(row.id));
  const pageIds = new Set(device.pages.map((page) => page.id));
  for (const known of account.encrypted_items) if (pageIds.has(String(known.item_id))) standIn("encrypted_items", known);

  // ── Which rows become one the account already has ────────────────────────
  const tagByName = new Map(account.tags.map((t) => [key(t.name), t.id]));
  const tags = device.tags.filter((tag) => {
    const known = tagByName.get(key(tag.name)) ?? accountById.tags.get(tag.id)?.id;
    if (!known) {
      // Two tags of one name on this device become one as well.
      tagByName.set(key(tag.name), tag.id);
      return true;
    }
    swap.set(tag.id.toLowerCase(), known);
    standIn("tags", account.tags.find((t) => t.id === known));
    joined.tags.push(String(tag.name ?? ""));
    return false;
  });

  const properties = device.property_definitions.filter((definition) => {
    const known = accountById.property_definitions.get(definition.id) ?? account.property_definitions.find(
      (d) => key(d.name) === key(definition.name) && d.type === definition.type && coversOptions(definition.config, d.config),
    );
    if (!known) return true;
    swap.set(definition.id.toLowerCase(), known.id);
    standIn("property_definitions", known);
    joined.properties.push(String(definition.name ?? ""));
    return false;
  });

  // The server compares names exactly, and logged hours point at them by name.
  const activityNames = new Set(account.activity_types.map((a) => a.name));
  const activities = device.activity_types.flatMap((activity) => {
    if (!activityNames.has(activity.name as string)) {
      activityNames.add(activity.name as string);
      // Renamed on one side since: hours logged here still use this name, so both stay.
      return [accountById.activity_types.has(activity.id) ? { ...activity, id: uuidv5(`${activity.id}|${activity.name}`, EDGE_ID_NAMESPACE) } : activity];
    }
    standIn("activity_types", account.activity_types.find((a) => a.name === activity.name));
    joined.activities.push(String(activity.name ?? ""));
    return [];
  });

  const moodByValue = new Map(account.moods.map((m) => [Number(m.value), m]));
  const moods = device.moods.filter((mood) => {
    const known = moodByValue.get(Number(mood.value)) ?? accountById.moods.get(mood.id);
    if (!known) {
      moodByValue.set(Number(mood.value), mood);
      return true;
    }
    standIn("moods", account.moods.find((m) => m.id === known.id));
    joined.moods++;
    if (key(known.label) !== key(mood.label)) renamedMoods.push({ from: String(mood.label ?? ""), to: String(known.label ?? "") });
    return false;
  });

  // ── Folders ──────────────────────────────────────────────────────────────
  // One of the same name in the same place is the same folder. Parents first, so a
  // folder's own place is settled before what is inside it.
  const folderKey = (parent: string | null, name: Value | undefined) => `${parent ?? ""}|${key(name)}`;
  const folderByPlace = new Map(account.folders.map((f) => [folderKey(f.parent_id as string | null, f.name), f.id]));
  const newFolders: Row[] = [];
  for (const folder of parentsFirst(device.folders)) {
    if (onlyHere("folders", [folder]).length === 0) continue;
    const parent = folder.parent_id ? (swap.get(String(folder.parent_id).toLowerCase()) ?? String(folder.parent_id)) : null;
    const known = folderByPlace.get(folderKey(parent, folder.name));
    if (known && accountById.folders.has(known)) {
      swap.set(folder.id.toLowerCase(), known);
      standIn("folders", accountById.folders.get(known));
    } else {
      newFolders.push(folder);
    }
  }

  // ── Pages ────────────────────────────────────────────────────────────────
  const accountPages = new Set(account.pages.map((p) => p.id));
  const titles = new Set(account.pages.map((p) => key(p.title)));
  const sharedPages = new Set<string>(); // this device's ids
  const pages = device.pages.flatMap((page) => {
    const system = systemPage(page);
    if (system) {
      const id = systemPageId(ids.to, system.kind, system.key);
      swap.set(page.id.toLowerCase(), id);
      if (!accountPages.has(id)) return [page];
      sharedPages.add(page.id);
      standIn("pages", accountById.pages.get(id));
      return [];
    }
    if (onlyHere("pages", [page]).length === 0) return [];
    if (page.deleted_at || !titles.has(key(page.title))) {
      titles.add(key(page.title));
      return [page];
    }
    let title = `${page.title} (this device)`;
    for (let n = 2; titles.has(key(title)); n++) title = `${page.title} (this device ${n})`;
    titles.add(key(title));
    renamedNotes.push(String(page.title ?? ""));
    return [{ ...page, title }];
  });

  // Locked on one side only: the page that stays is locked, and takes from the other
  // what locking moved out of it. Both texts are then there at the next unlock.
  const encryptedIds = new Set([...account.encrypted_items, ...device.encrypted_items].map((row) => String(row.item_id)));
  for (const page of device.pages) {
    const known = accountById.pages.get(page.id);
    if (!known || !encryptedIds.has(page.id) || systemPage(page) || (isLocked(page) && isLocked(known))) continue;
    const at = kept.pages.indexOf(page);
    const [stays, other] = at < 0 ? [known, page] : [page, known];
    const properties = JSON.stringify({ ...parse(other.properties), ...parse(stays.properties), encrypted: true });
    if (at >= 0) kept.pages.splice(at, 1);
    kept.pages.push({ ...stays, properties });
    standIns.pages.delete(known.id);
  }

  // Blocks joining a page the account has go after its own.
  const lastRanks = new Map<string, string>();
  for (const block of account.blocks) {
    const [pageId, rank] = [String(block.page_id), String(block.sort_rank)];
    if (rank > (lastRanks.get(pageId) ?? "")) lastRanks.set(pageId, rank);
  }
  const lastRankOn = (pageId: string) => lastRanks.get(swap.get(pageId.toLowerCase()) ?? pageId);
  const nextRank = new Map<string, LexoRank>();
  const blocks = onlyHere("blocks", device.blocks)
    .sort((a, b) => (String(a.sort_rank) < String(b.sort_rank) ? -1 : 1))
    .flatMap((block) => {
      const pageId = String(block.page_id);
      if (!sharedPages.has(pageId)) return [block];
      if (isStarterBlock(block)) return [];
      const last = lastRankOn(pageId);
      if (!last && !nextRank.has(pageId)) return [block];
      const rank = (nextRank.get(pageId) ?? parseRank(last!)).genNext();
      nextRank.set(pageId, rank);
      return [{ ...block, sort_rank: rank.format() }];
    });
  const pagesWithBlocks = new Set(blocks.map((b) => String(b.page_id)));
  const journalPages = device.pages.filter((p) => systemPage(p)?.kind === "journal" && pagesWithBlocks.has(p.id));
  for (const page of journalPages) if (lastRankOn(page.id)) sharedJournalDays++;

  // ── One per day, one per hour ────────────────────────────────────────────
  const settle = (table: SyncedTable, row: Row, known: Row | undefined, same: boolean, count: () => void): Row[] => {
    if (!known) return [row];
    if (!same) count();
    // Under the account's id, so the upload replaces its row instead of adding one.
    if (!same && winner === "device") return [{ ...row, id: known.id }];
    standIn(table, known);
    return [];
  };
  const ratingByDay = new Map(account.daily_ratings.map((r) => [String(r.rating_date).slice(0, 10), r]));
  const ratings = device.daily_ratings.flatMap((row) => {
    const known = ratingByDay.get(String(row.rating_date).slice(0, 10)) ?? accountById.daily_ratings.get(row.id);
    return settle("daily_ratings", row, known, Number(known?.score) === Number(row.score), () => conflicts.ratings++);
  });
  const logByHour = new Map(account.time_logs.map((l) => [hourKey(l.start_timestamp), l]));
  const hours = device.time_logs.flatMap((row) => {
    const known = logByHour.get(hourKey(row.start_timestamp)) ?? accountById.time_logs.get(row.id);
    return settle("time_logs", row, known, known?.activity_name === row.activity_name, () => conflicts.hours++);
  });

  const tasks = onlyHere("tasks", device.tasks);
  // The account's row knows whether its bytes were uploaded, so that one stays.
  const attachments = device.attachments.filter((row) => {
    const known = accountById.attachments.get(row.id);
    standIn("attachments", known);
    return !known;
  });
  /** Links have ids made from what they join, so the same id is the same link. */
  const newLinks = (table: "entity_tags" | "edges", rows: Row[]) =>
    once(rows).filter((row) => {
      const known = accountById[table].get(row.id);
      standIn(table, known);
      return !known;
    });

  // ── Rewrite what goes up ─────────────────────────────────────────────────
  const once = (rows: Row[]): Row[] => [...new Map(rows.map((row) => [row.id, row])).values()];

  const rows: DeviceRows = {
    encryption_keys: [...keys, ...kept.encryption_keys].map(rewrite),
    encrypted_items: encryptedItems.map(rewrite),
    folders: parentsFirst([...newFolders, ...kept.folders]).map(rewrite),
    pages: [...pages, ...kept.pages].map(rewrite),
    blocks: [...blocks, ...kept.blocks].map(rewrite),
    tags: tags.map(rewrite),
    tasks: [...tasks, ...kept.tasks].map(rewrite),
    entity_tags: newLinks("entity_tags", device.entity_tags.map(rewrite).map((r) => ({ ...r, id: uuidv5(`${r.entity_id}|${r.tag_id}`, TAG_LINK_NAMESPACE) }))),
    edges: newLinks("edges", device.edges.map(rewrite).map((r) => ({ ...r, id: uuidv5(`${r.source_block_id}|${r.target_id}|${r.type}`, EDGE_ID_NAMESPACE) }))),
    // The bytes are on this device only, whatever the row said before.
    attachments: attachments.map(rewrite).map((r) => ({ ...r, sync_state: "pending" })),
    activity_types: activities.map(rewrite),
    moods: moods.map(rewrite),
    daily_ratings: ratings.map(rewrite),
    time_logs: hours.map(rewrite),
    property_definitions: properties.map(rewrite),
  };

  // Bookmarks, quotes, events and highlights each live as blocks on one page.
  const collections = new Set(
    device.pages.flatMap((p) => {
      const system = systemPage(p);
      return system && system.kind !== "journal" ? [swap.get(p.id.toLowerCase())!] : [];
    }),
  );

  return {
    rows,
    standIns: Object.fromEntries(SYNCED_TABLES.map((table) => [table, [...standIns[table].values()]])) as DeviceRows,
    summary: {
      onDevice: SYNCED_TABLES.reduce((sum, table) => sum + device[table].length, 0),
      uploads: {
        tasks: rows.tasks.length,
        notes: rows.pages.filter((p) => !systemPage(p)).length,
        items: rows.blocks.filter((b) => collections.has(String(b.page_id)) && b.type !== "text").length,
        journalDays: journalPages.length,
        hours: rows.time_logs.length,
        ratings: rows.daily_ratings.length,
        files: rows.attachments.length,
        tags: rows.tags.length,
        activities: rows.activity_types.length,
        moods: rows.moods.length,
        properties: rows.property_definitions.length,
      },
      joined,
      conflicts,
      sharedJournalDays,
      renamedMoods,
      renamedNotes,
    },
  };
}
