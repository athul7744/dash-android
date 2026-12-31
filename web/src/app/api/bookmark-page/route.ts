import { NextResponse } from "next/server";

import { fetchPublic } from "@/lib/web-fetch/fetch-public";
import { ARTICLE_MAX_BYTES, ARTICLE_TIMEOUT_MS } from "@/lib/web-fetch/page-metadata";
import { createClient } from "@/lib/supabase/server";

/**
 * Page proxy: given `?url=`, return that page's bytes, for the client to take the article
 * out of. Locked down like the metadata and image proxies. The bytes go out as a plain
 * file, never as HTML: opened in a tab, another site's page would run as part of Dash.
 */

const USER_AGENT = "Mozilla/5.0 (compatible; DashBookmarks/1.0; +https://dash.local)";

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const res = await fetchPublic(new URL(request.url).searchParams.get("url") ?? "", {
      signal: AbortSignal.timeout(ARTICLE_TIMEOUT_MS),
      headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml" },
    });
    if (!res) return NextResponse.json({ error: "Missing or refused url" }, { status: 400 });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !res.body || !type.includes("html")) return NextResponse.json({ error: "Not a page" }, { status: 415 });

    const reader = res.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    for (let size = 0; size < ARTICLE_MAX_BYTES; ) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.byteLength;
    }
    void reader.cancel();
    return new NextResponse(new Blob(chunks), {
      headers: { "Content-Type": "application/octet-stream", "X-Content-Type-Options": "nosniff", "X-Page-Type": type, "Cache-Control": "private, no-store" },
    });
  } catch {
    return NextResponse.json({ error: "Fetch failed" }, { status: 502 });
  }
}
