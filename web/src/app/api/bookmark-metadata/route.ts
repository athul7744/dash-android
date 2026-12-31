import { NextResponse } from "next/server";

import { fetchPublic } from "@/lib/web-fetch/fetch-public";
import { fetchableUrl, PAGE_MAX_BYTES, PAGE_TIMEOUT_MS, readPageMetadata, type ReadText } from "@/lib/web-fetch/page-metadata";
import { createClient } from "@/lib/supabase/server";

/**
 * Best-effort page-metadata proxy: given `?url=`, fetch the page server-side and
 * return `{ title, description, image, host }` so the client can prefill a
 * bookmark's title. This is a server-side URL fetcher, so it is deliberately
 * locked down: auth-gated, http(s)-only, and refuses private/loopback hosts
 * (SSRF guard), with a timeout and a response-size cap.
 */

const USER_AGENT =
  "Mozilla/5.0 (compatible; DashBookmarks/1.0; +https://dash.local)";

const read: ReadText = async (url, accept, { stopAtHead }) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PAGE_TIMEOUT_MS);
  try {
    const res = await fetchPublic(url, {
      signal: controller.signal,
      headers: { "User-Agent": USER_AGENT, Accept: accept },
    });
    if (!res?.ok || !res.body) return null;
    const contentType = res.headers.get("content-type") ?? "";

    // Read up to the cap, then stop — metadata lives in <head>.
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let text = "";
    let received = 0;
    while (received < PAGE_MAX_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      text += decoder.decode(value, { stream: true });
      if (stopAtHead && /<\/head>/i.test(text)) break; // got the head, no need for the body
    }
    void reader.cancel();
    return { contentType, text };
  } finally {
    clearTimeout(timeout);
  }
};

export async function GET(request: Request) {
  // Auth-gate: only signed-in users may drive the proxy.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const target = fetchableUrl(new URL(request.url).searchParams.get("url") ?? "");
  if (!target) return NextResponse.json({ error: "Missing or refused url" }, { status: 400 });
  return NextResponse.json(await readPageMetadata(target, read));
}
