"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { useCapture } from "@/components/capture/CaptureProvider";
import { IS_ANDROID_BUILD } from "@/lib/shared/storage-mode";
import { DashWidget } from "@/lib/shared/widget";

/** Has no page of its own: it opens capture over the current one. */
const CAPTURE_ROUTE = "/?capture=1";

/**
 * Goes where a tapped home-screen widget, or a share from another app, points. If Dash was closed, Android loads
 * the route itself and only capture is left to open. Renders nothing.
 */
export function WidgetLinks() {
  const router = useRouter();
  const openCapture = useCapture();

  useEffect(() => {
    if (!IS_ANDROID_BUILD) return;
    if (window.location.pathname + window.location.search === CAPTURE_ROUTE) {
      window.history.replaceState(window.history.state, "", "/");
      openCapture();
    }
    const listener = DashWidget.addListener("open", ({ route }) => {
      if (route === CAPTURE_ROUTE) openCapture();
      else router.push(route);
    });
    return () => void listener.then((handle) => handle.remove());
  }, [router, openCapture]);

  return null;
}
