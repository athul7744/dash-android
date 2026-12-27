"use client";

import { useSyncExternalStore } from "react";

import { IS_ANDROID_BUILD, storageMode, type StorageMode } from "@/lib/shared/storage-mode";

// A switch reloads the app, so nothing changes while a page is up.
const never = () => () => {};

export function useStorageMode(): StorageMode {
  return useSyncExternalStore(never, storageMode, () => (IS_ANDROID_BUILD ? "offline" : "cloud"));
}
