"use client";

import { Share2 } from "lucide-react";

import { useToast } from "@/components/toast/ToastProvider";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Share } from "@/lib/shared/share-out";
import { IS_ANDROID_BUILD } from "@/lib/shared/storage-mode";

/** "Share" in an item's menu. Missing where the browser has nowhere to share to. */
export function ShareItem({ title, getText, disabled }: { title?: string; getText: () => string; disabled?: boolean }) {
  const { toast } = useToast();
  if (!IS_ANDROID_BUILD && (typeof navigator === "undefined" || typeof navigator.share !== "function")) return null;
  return (
    <DropdownMenuItem
      disabled={disabled}
      onClick={() => {
        const item = { title, text: getText() };
        // Closing the browser's list is not a failure.
        const shared = IS_ANDROID_BUILD ? Share.text(item) : navigator.share(item).catch((error: Error) => (error.name === "AbortError" ? undefined : Promise.reject(error)));
        shared.catch(() => toast({ message: "Couldn't share that", kind: "failed" }));
      }}
    >
      <Share2 aria-hidden />
      Share
    </DropdownMenuItem>
  );
}
