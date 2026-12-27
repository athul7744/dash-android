"use client";

import { useEffect } from "react";

import { useToast } from "@/components/toast/ToastProvider";
import { LATEST_RELEASE_URL } from "@/lib/shared/links";
import { watchReleases } from "@/lib/shared/releases";
import { IS_ANDROID_BUILD } from "@/lib/shared/storage-mode";

/** Says when a newer Android app is out. Renders nothing. */
export function ReleaseWatcher() {
  const { toast } = useToast();
  useEffect(() => {
    if (!IS_ANDROID_BUILD) return;
    return watchReleases((version) =>
      toast({
        message: `Dash ${version} is out.`,
        kind: "update",
        actionLabel: "Get it",
        onAction: () => window.open(LATEST_RELEASE_URL, "_blank", "noopener"),
        duration: 20_000,
      }),
    );
  }, [toast]);
  return null;
}
