import { onBackgroundPage } from "@/lib/shared/background-page";
import { logger } from "@/lib/shared/logger";
import { DashWidget } from "@/lib/shared/widget";

/**
 * Whether GitHub has a newer Android app than this one. The app comes from there,
 * not from a store, so nothing else would say. Only GitHub is asked, and nothing
 * about the user or their data is sent.
 */
const LATEST = "https://api.github.com/repos/athul7744/dash-android/releases/latest";

export const RELEASE_NOTICE_KEY = "release-notice";
const CHECKED_KEY = "release-checked";
const DAY_MS = 24 * 3_600_000;
const LIMIT_MS = 15_000;

const numbers = (version: string) => version.replace(/^v/i, "").split(".").map((part) => parseInt(part, 10) || 0);

export function isNewer(version: string, than: string): boolean {
  const [a, b] = [numbers(version), numbers(than)];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return false;
}

export const installedVersion = async () => (await DashWidget.version()).version;

/** The newer version's number, or null if this is the newest. Throws when GitHub can't be reached. */
export async function newerRelease(): Promise<string | null> {
  const response = await fetch(LATEST, { headers: { Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(LIMIT_MS) });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  const { tag_name: tag } = (await response.json()) as { tag_name?: unknown };
  if (typeof tag !== "string" || !/^v?\d+(\.\d+)*$/i.test(tag)) throw new Error("GitHub sent no version");
  localStorage.setItem(CHECKED_KEY, String(Date.now()));
  return isNewer(tag, await installedVersion()) ? tag.replace(/^v/i, "") : null;
}

/** Looks when Dash comes on screen, once a day at most. Returns a way to stop. */
export function watchReleases(onNewer: (version: string) => void): () => void {
  if (onBackgroundPage()) return () => {};
  let busy = false;
  const check = async () => {
    if (busy || document.visibilityState !== "visible" || !navigator.onLine) return;
    if (localStorage.getItem(RELEASE_NOTICE_KEY) === "off") return;
    const since = Date.now() - Number(localStorage.getItem(CHECKED_KEY) ?? 0);
    // Below zero, the clock has been set back.
    if (since >= 0 && since < DAY_MS) return;
    busy = true;
    try {
      const version = await newerRelease();
      if (version) onNewer(version);
    } catch (error) {
      // Tried again the next time Dash comes on screen.
      logger.warn("Looking for a new version failed:", error);
    } finally {
      busy = false;
    }
  };
  void check();
  document.addEventListener("visibilitychange", check);
  return () => document.removeEventListener("visibilitychange", check);
}
