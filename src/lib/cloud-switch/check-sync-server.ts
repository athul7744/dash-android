const TIMEOUT_MS = 15_000;

/**
 * Asks PowerSync to open this account's stream, and hangs up once it agrees.
 * Done before any data moves: with a wrong address the rows would switch over
 * and then never sync.
 */
export async function checkSyncServer(powersyncUrl: string, token: string): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let status: number;
  try {
    const response = await fetch(`${powersyncUrl}/sync/stream`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Token ${token}` },
      body: JSON.stringify({ buckets: [], include_checksum: true, raw_data: true }),
      signal: controller.signal,
    });
    status = response.status;
  } catch {
    throw new Error("Couldn't reach PowerSync. Check its address.");
  } finally {
    clearTimeout(timeout);
    controller.abort();
  }
  if (status === 401 || status === 403) throw new Error("PowerSync refused your sign-in. Check that its instance is connected to this Supabase project.");
  if (status < 200 || status >= 300) throw new Error(`PowerSync answered with an error (${status}). Check its address.`);
}
