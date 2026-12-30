import { registerPlugin } from "@capacitor/core";

import { stripRefs } from "@/lib/links/tokens";

/** What Dash gives to other apps and takes from them on Android (`SharePlugin.kt`). */
interface SharePlugin {
  /** Opens Android's list of apps. */
  text(options: { title?: string; text: string }): Promise<void>;
  /** Puts a PNG on the clipboard. */
  copyImage(options: { base64: string }): Promise<void>;
  /** The pictures of the share `id`; `gone` when the phone no longer has them. */
  pictures(options: { id: string }): Promise<{ gone: boolean; pictures: { path: string; name: string; type: string }[] }>;
  drop(options: { id: string }): Promise<void>;
}

export const Share = registerPlugin<SharePlugin>("Share");

/** A quote as it reads elsewhere: the words, who said them, where they are from. */
export function quoteAsText({ text, author, link }: { text: string; author: string; link: string }): string {
  return [`“${stripRefs(text).trim()}”`, author.trim() && `— ${author.trim()}`, link.trim()].filter(Boolean).join("\n");
}

export function bookmarkAsText({ title, url }: { title: string; url: string }): string {
  return [title.trim() === url.trim() ? "" : title.trim(), url.trim()].filter(Boolean).join("\n");
}
