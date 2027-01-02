"use client";

import { useEffect, useState } from "react";
import { useStatus } from "@powersync/react";

import { useCachedQuery } from "@/hooks/use-cached-query";
import { useStorageMode } from "@/hooks/use-storage-mode";
import { useStoredChoice } from "@/hooks/use-stored-choice";
import { FIRST_RUN_KEY } from "@/lib/shared/first-run";

const STAGES = [{ value: "new" }, { value: "starting" }, { value: "done" }] as const;

/** How far this device is: not welcomed yet, trying Dash out (the Get started list shows), or past both. */
export const useFirstRunStage = () => useStoredChoice<(typeof STAGES)[number]["value"]>(FIRST_RUN_KEY, STAGES, "new");

/** Hands back whether it was asked after the first sync: an answer from before says nothing of the account. */
const IN_USE_SQL = `SELECT ? AS settled, EXISTS (SELECT 1 FROM tasks) OR EXISTS (SELECT 1 FROM pages)
  OR EXISTS (SELECT 1 FROM activity_types) OR EXISTS (SELECT 1 FROM moods) OR EXISTS (SELECT 1 FROM tags) AS used`;
/** For a device that has been welcomed: reads no table, so no write runs it again. */
const KNOWN_SQL = "SELECT 1 AS used";

/** How long a new device waits for its account before it shows the dashboard anyway: it may have no connection. */
const SYNC_WAIT_MS = 8000;

/**
 * What the home screen opens on. Only a device with nothing in Dash is welcomed, so
 * an update, a restored backup and a second device all go straight to the dashboard.
 * Before a first sync an empty database says nothing, so the loader stays until it is done.
 */
export function useFirstRun(): "asking" | "welcome" | "dashboard" {
  const [stage, setStage] = useFirstRunStage();
  const isNew = stage === "new";
  const mode = useStorageMode();
  const { hasSynced } = useStatus();
  const settled = mode === "offline" || Boolean(hasSynced);
  const { data, isLoading, isStale } = useCachedQuery<{ used: number; settled?: number }>(isNew ? IN_USE_SQL : KNOWN_SQL, isNew ? [settled ? 1 : 0] : []);
  const known = !isLoading && !isStale;
  const used = known && Boolean(data[0]?.used);
  // Once it shows it stays: something saved by a share or a widget meanwhile doesn't end it.
  const [welcoming, setWelcoming] = useState(false);
  if (isNew && known && !used && !welcoming && data[0]?.settled) setWelcoming(true);

  useEffect(() => {
    if (isNew && used && !welcoming) setStage("done");
  }, [isNew, used, welcoming, setStage]);

  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!isNew || settled) return;
    const timer = setTimeout(() => setWaited(true), SYNC_WAIT_MS);
    return () => clearTimeout(timer);
  }, [isNew, settled]);

  if (!isNew) return "dashboard";
  if (welcoming) return "welcome";
  return used || (waited && !settled) ? "dashboard" : "asking";
}
