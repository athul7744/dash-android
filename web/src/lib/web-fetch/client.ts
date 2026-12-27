import { registerPlugin } from "@capacitor/core";

import { IS_ANDROID_BUILD } from "@/lib/shared/storage-mode";

import { fetchableUrl, IMAGE_MAX_BYTES, PAGE_MAX_BYTES, PAGE_TIMEOUT_MS, readPageMetadata, type FetchedMetadata, type ReadText } from "./page-metadata";

/**
 * Reading other sites, which a page may not do itself (CORS). On the web the
 * server does it (`/api/bookmark-metadata`, `/api/remote-image`). The Android app
 * has no server, so its native side does (`WebFetchPlugin.java`).
 */
interface WebFetchPlugin {
  /** The first `maxBytes` of the answer. `complete` is false when there was more. */
  get(options: { url: string; accept: string; maxBytes: number; timeoutMs: number; stopAtHead: boolean }): Promise<{
    status: number;
    contentType: string;
    base64: string;
    complete: boolean;
  }>;
}
const WebFetch = registerPlugin<WebFetchPlugin>("WebFetch");

const toBytes = (base64: string) => Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
const isSuccess = (status: number) => status >= 200 && status < 300;
/** Android refuses plain http, and most sites that link with it answer on https too. */
const secure = (url: string) => url.replace(/^http:/i, "https:");

const readNative: ReadText = async (url, accept, { stopAtHead }) => {
  const answer = await WebFetch.get({ url: secure(url), accept, maxBytes: PAGE_MAX_BYTES, timeoutMs: PAGE_TIMEOUT_MS, stopAtHead });
  if (!isSuccess(answer.status)) return null;
  return { contentType: answer.contentType, text: new TextDecoder().decode(toBytes(answer.base64)) };
};

/** A page's title, description and image. Null on any failure: offline, a refused host, a timeout. */
export async function fetchPageMetadata(url: string): Promise<FetchedMetadata | null> {
  try {
    if (IS_ANDROID_BUILD) {
      const target = fetchableUrl(url);
      return target && (await readPageMetadata(target, readNative));
    }
    const res = await fetch(`/api/bookmark-metadata?url=${encodeURIComponent(url)}`);
    return res.ok ? ((await res.json()) as FetchedMetadata) : null;
  } catch {
    return null;
  }
}

/** An image's bytes, or null when it isn't one, is too large, or can't be had. */
export async function fetchImageBytes(url: string): Promise<Blob | null> {
  if (!IS_ANDROID_BUILD) {
    const res = await fetch(`/api/remote-image?url=${encodeURIComponent(url)}`);
    return res.ok ? res.blob() : null;
  }
  const target = fetchableUrl(url);
  if (!target) return null;
  const answer = await WebFetch.get({ url: secure(target.toString()), accept: "image/*", maxBytes: IMAGE_MAX_BYTES, timeoutMs: PAGE_TIMEOUT_MS, stopAtHead: false });
  if (!isSuccess(answer.status) || !answer.complete || !answer.contentType.startsWith("image/")) return null;
  return new Blob([toBytes(answer.base64)], { type: answer.contentType.split(";")[0].trim() });
}
