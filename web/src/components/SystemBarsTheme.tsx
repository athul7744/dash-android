"use client";

import { useEffect } from "react";
import { SystemBars, SystemBarsStyle } from "@capacitor/core";
import { useTheme } from "next-themes";

import { IS_ANDROID_BUILD } from "@/lib/shared/storage-mode";

/**
 * Keeps the clock and icons in Android's bars readable. Dash draws behind them, and
 * its theme can differ from the phone's. Renders nothing.
 */
export function SystemBarsTheme() {
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    if (!IS_ANDROID_BUILD || !resolvedTheme) return;
    void SystemBars.setStyle({ style: resolvedTheme === "dark" ? SystemBarsStyle.Dark : SystemBarsStyle.Light });
  }, [resolvedTheme]);
  return null;
}
