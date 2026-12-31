import { parseMetadataHtml, type PageMetadata } from "@/lib/bookmarks/metadata";
import { oembedEndpoint, parseOembed } from "@/lib/bookmarks/oembed";
import { isBlockedHost } from "@/lib/bookmarks/ssrf";

/**
 * A page's title, description and image. Shared by the web's server route and the
 * Android app, which differ only in how they fetch.
 */

/** What a page may cost to read. */
export const PAGE_TIMEOUT_MS = 5000;
// The read stops at `</head>`, so this cap only binds on pages whose head is
// mostly script — and those are common enough to matter: YouTube puts its og
// tags 685 KB in, so at 512 KB a video link came back with nothing at all.
export const PAGE_MAX_BYTES = 1024 * 1024;
/** A whole page, for its text. Long ones with inline scripts and styles pass 1 MB. */
export const ARTICLE_MAX_BYTES = 4 * 1024 * 1024;
export const ARTICLE_TIMEOUT_MS = 15_000;
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024; // Previews and inline images, not large media.

/** Fetches text. Null when the answer isn't a success; throws when there is none. */
export type ReadText = (url: string, accept: string, options: { stopAtHead: boolean }) => Promise<{ contentType: string; text: string } | null>;

export type FetchedMetadata = Partial<Pick<PageMetadata, "title" | "description" | "image">> & { host: string };

/** A web address that may be fetched: http or https, and not a private host. */
export function fetchableUrl(raw: string): URL | null {
  try {
    const url = new URL(raw);
    return (url.protocol === "http:" || url.protocol === "https:") && !isBlockedHost(url.hostname) ? url : null;
  } catch {
    return null;
  }
}

export async function readPageMetadata(target: URL, read: ReadText): Promise<FetchedMetadata> {
  const host = target.hostname;
  const url = target.toString();
  try {
    const page = await read(url, "text/html,application/xhtml+xml", { stopAtHead: true });
    if (!page || !page.contentType.includes("html")) return { host };
    return { ...(await fillFromOembed(url, page.text, parseMetadataHtml(page.text), read)), host };
  } catch {
    // Even a page we couldn't read may have a known oEmbed provider.
    return { ...(await fillFromOembed(url, "", parseMetadataHtml(""), read)), host };
  }
}

type Metadata = { title: string; description: string; image: string };

/**
 * Fill what scraping missed from the page's oEmbed endpoint, if it has one.
 *
 * What counts as "missed" is the whole point. An `og:` tag is the page's answer
 * about itself and is always kept. A `<title>` element and a `name="description"`
 * are the *site's* — usually the same thing, but not on a page built in the
 * browser: YouTube's shell says " - YouTube" and describes YouTube, non-empty
 * and useless, which is why filling only empty fields left a video titled after
 * the site. So when the provider answers about this page, its title wins over a
 * site-level one, and a site-level description is dropped rather than shown —
 * oEmbed carries no description, and nothing is better than boilerplate.
 *
 * Skipped when the page already gave its own title and an image, so an ordinary
 * site costs no extra request.
 */
async function fillFromOembed(pageUrl: string, html: string, scraped: PageMetadata, read: ReadText): Promise<Metadata> {
  if (scraped.titleFromOg && scraped.image) return scraped;

  const endpoint = oembedEndpoint(pageUrl, html);
  if (!endpoint) return scraped;

  // A discovered endpoint comes from the page, so it gets the same guard the
  // page did — otherwise a hostile page names an internal host and we fetch it.
  const target = fetchableUrl(endpoint);
  if (!target) return scraped;

  try {
    const answer = await read(target.toString(), "application/json", { stopAtHead: false });
    if (!answer) return scraped;
    const embed = parseOembed(JSON.parse(answer.text));
    const providerAnswered = Boolean(embed.title || embed.image);
    // Dropping a site-level description is only right for a page that said
    // nothing about *itself* — the shell signature. A page with an og:image but
    // no og:title reaches here too, and its `name="description"` is very likely
    // the real thing.
    const isShell = !scraped.titleFromOg && !scraped.image;
    const siteLevelOnly = providerAnswered && isShell && !scraped.descriptionFromOg;
    return {
      title: scraped.titleFromOg ? scraped.title : embed.title || scraped.title,
      description: siteLevelOnly ? "" : scraped.description,
      image: scraped.image || embed.image,
    };
  } catch {
    return scraped;
  }
}
