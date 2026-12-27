import { IS_ANDROID_BUILD } from "@/lib/shared/storage-mode";

/**
 * The cloud this copy of Dash syncs with. A web deployment has its own, set when
 * it is built. The Android app is built without one: the user enters theirs when
 * they set up sync, and it is kept on the device. While sync is on, the database
 * holds it too, and has the last word (`agreeOnStorage` in `powersync/db.ts`).
 */
export interface ServerConfig {
  supabaseUrl: string;
  publishableKey: string;
  powersyncUrl: string;
}

const KEY = "sync-server";

export function savedServer(): ServerConfig | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as ServerConfig | null;
    return saved?.supabaseUrl && saved.publishableKey && saved.powersyncUrl ? saved : null;
  } catch {
    return null;
  }
}

export function saveServer(config: ServerConfig): void {
  window.localStorage.setItem(KEY, JSON.stringify(config));
}

/** Null in an Android app where sync was never set up. */
export function serverConfig(): ServerConfig | null {
  if (IS_ANDROID_BUILD) return typeof window === "undefined" ? null : savedServer();
  return {
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!,
    publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    powersyncUrl: process.env.NEXT_PUBLIC_POWERSYNC_URL!,
  };
}

/** The Supabase project's host, to show which server this is. */
export function serverHost(): string {
  const server = savedServer();
  return server ? new URL(server.supabaseUrl).host : "";
}

export type ServerErrors = Partial<Record<keyof ServerConfig, string>>;

function cleanUrl(text: string): { url: string } | { error: string } {
  const typed = text.trim();
  if (!typed) return { error: "Enter an address." };
  let url: URL;
  try {
    url = new URL(typed.includes("://") ? typed : `https://${typed}`);
  } catch {
    return { error: "This isn't a web address." };
  }
  const here = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  // The app's own page is https, so Android refuses plain http from it.
  if (url.protocol !== "https:" && !here) return { error: "Use an address that starts with https://." };
  return { url: `${url.origin}${url.pathname}`.replace(/\/+$/, "") };
}

/** True for a key that skips every access rule. Such a key must never be kept on a phone. */
function isSecretKey(key: string): boolean {
  if (key.startsWith("sb_secret_")) return true;
  const [, payload] = key.split(".");
  if (!payload) return false;
  try {
    const { role } = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))) as { role?: string };
    return role === "service_role";
  } catch {
    return false;
  }
}

/** Tidies what the user typed, or says what is wrong with each field. */
export function readServerInput(input: ServerConfig): { config: ServerConfig } | { errors: ServerErrors } {
  const supabase = cleanUrl(input.supabaseUrl);
  const powersync = cleanUrl(input.powersyncUrl);
  const publishableKey = input.publishableKey.trim();
  const errors: ServerErrors = {};
  if ("error" in supabase) errors.supabaseUrl = supabase.error;
  else if (/(^|\.)supabase\.com$/.test(new URL(supabase.url).hostname)) errors.supabaseUrl = "This is the dashboard. Use the Project URL, which ends in supabase.co.";
  if ("error" in powersync) errors.powersyncUrl = powersync.error;
  if (!publishableKey) errors.publishableKey = "Enter the key.";
  else if (isSecretKey(publishableKey)) errors.publishableKey = "This is a secret key, which gives full access to everyone's data. Use the publishable key.";
  if ("error" in supabase || "error" in powersync || Object.keys(errors).length > 0) return { errors };
  return { config: { supabaseUrl: supabase.url, publishableKey, powersyncUrl: powersync.url } };
}
