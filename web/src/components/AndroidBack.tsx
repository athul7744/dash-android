"use client";

import { useEffect } from "react";

import { IS_ANDROID_BUILD } from "@/lib/shared/storage-mode";

declare global {
  interface Window {
    /** MainActivity calls this on Android's back button. True if it closed something. */
    dashBack?: () => boolean;
  }
}

const OPEN_OVERLAY = ["dialog", "alertdialog", "menu", "listbox"]
  .map((role) => `[role="${role}"]:not([data-closed], [aria-hidden="true"], [aria-hidden="true"] *)`)
  .concat("[data-closes-on-back]")
  .join(", ");

/** Closes the top dialog, sheet, menu or find bar the way Escape does. */
function closeOverlay(): boolean {
  const open = [...document.querySelectorAll<HTMLElement>(OPEN_OVERLAY)].filter((el) => el.getClientRects().length > 0);
  const top = open.at(-1);
  if (!top) return false;
  // From inside the overlay, so a field in the page behind doesn't take it.
  const target = top.contains(document.activeElement) ? document.activeElement! : top;
  target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
  return true;
}

/** Lets Android's back button close what is open before it leaves the screen. Renders nothing. */
export function AndroidBack() {
  useEffect(() => {
    if (!IS_ANDROID_BUILD) return;
    window.dashBack = closeOverlay;
    return () => void delete window.dashBack;
  }, []);
  return null;
}
