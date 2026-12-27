import type { SupabaseClient } from "@supabase/supabase-js";

import { SYNCED_TABLES, type AccountRows, type DeviceRows, type Row } from "./merge-plan";

/** Asked for at a time. A project can be set to send fewer. */
const PAGE = 1000;

/** Every row of a table, a page at a time. */
async function readAll(client: SupabaseClient, table: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    const { data, error } = await client.from(table).select("*").order("id").range(rows.length, rows.length + PAGE - 1);
    if (error) throw new Error(error.message);
    // Only an empty page is the end: a short one may be the project's own limit.
    if (!data?.length) return rows;
    rows.push(...(data as Row[]).map(asLocal));
  }
}

/** A server row as this device stores it: JSON columns are text here. */
function asLocal(row: Row): Row {
  return Object.fromEntries(Object.entries(row).map(([column, value]) => [column, value !== null && typeof value === "object" ? JSON.stringify(value) : value])) as Row;
}

async function count(client: SupabaseClient, table: string): Promise<number> {
  const { count: n, error } = await client.from(table).select("id", { count: "exact", head: true });
  if (error) throw new Error(error.message);
  return n ?? 0;
}

/**
 * Reads the signed-in account, to compare with this device. Changes nothing.
 * An empty device has nothing to compare, so then the rows are only counted.
 */
export async function readAccountRows(client: SupabaseClient, device: DeviceRows): Promise<AccountRows> {
  const isEmpty = SYNCED_TABLES.every((table) => device[table].length === 0);
  const tables = await Promise.all(SYNCED_TABLES.map(async (table) => {
    const rows = isEmpty ? [] : await readAll(client, table);
    return { table, rows, total: isEmpty ? await count(client, table) : rows.length };
  }));
  return {
    ...(Object.fromEntries(tables.map(({ table, rows }) => [table, rows])) as DeviceRows),
    total: tables.reduce((sum, { total }) => sum + total, 0),
  };
}
