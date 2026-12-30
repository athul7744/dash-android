import { setScreenPrivate } from "@/lib/encryption/biometric";
import { leaveApp } from "@/lib/encryption/session";
import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";

import { db } from "@/lib/powersync/db";
import type { Task } from "@/lib/powersync/AppSchema";
import { materializeDueEvents, materializeOccurrence } from "@/lib/events/materialize";
import { flushAllBlockDocumentPersisters } from "@/lib/notes/editor/block-persister";
import { flushAllUpdates, flushForPause } from "@/lib/shared/debounced-update";
import { logger } from "@/lib/shared/logger";
import { IS_ANDROID_BUILD } from "@/lib/shared/storage-mode";
import { setTaskState } from "@/lib/tasks/tasks";
import { logLinkedEvents } from "@/lib/tasks/undo-state";
import { setDailyRating } from "@/lib/tracker/ratings";

/**
 * The web half of the Android home-screen widgets. They read the database
 * themselves but never write to it: a tap waits in a list on the phone until
 * `applyWidgetActions` saves it the way the app saves its own.
 */

/** `task:<id>` holds done or not; `mood:<yyyy-MM-dd>` a score, or null to clear it. `at` is the tap's time in ms. */
interface WidgetAction {
  key: string;
  value: boolean | number | null;
  at: number;
  /** `event id/yyyy-MM-dd` for a task that event had still to add. */
  from?: string;
}

type WidgetKind = "tasks" | "tracker" | "quotes";

interface DashWidgetPlugin {
  refresh(options: { kind: WidgetKind }): Promise<void>;
  actions(): Promise<{ actions: WidgetAction[] }>;
  saved(options: { key: string; at: number }): Promise<void>;
  /** The installed app's version, such as `1.1`. */
  version(): Promise<{ version: string }>;
  /** What to do while Dash is closed. */
  plan(options: { sync: boolean; backup: boolean }): Promise<void>;
  /** The work a "work" event asked for is done. */
  worked(): Promise<void>;
  addListener(event: "action" | "work", listener: () => void): Promise<PluginListenerHandle>;
  addListener(event: "open", listener: (data: { route: string }) => void): Promise<PluginListenerHandle>;
}

export const DashWidget = registerPlugin<DashWidgetPlugin>("DashWidget");

/**
 * What each widget shows. A change waits the whole throttle before it is told, so
 * keep it short; the native side joins changes that come faster than it draws.
 * Blocks change on every pause in typing, so quotes wait longer.
 */
const WATCHED: { kind: WidgetKind; tables: string[]; throttleMs: number }[] = [
  { kind: "tasks", tables: ["tasks"], throttleMs: 50 },
  { kind: "tracker", tables: ["time_logs", "activity_types", "daily_ratings", "moods"], throttleMs: 50 },
  { kind: "quotes", tables: ["blocks"], throttleMs: 1000 },
];

async function applyTask(id: string, done: boolean, at: Date, from?: string): Promise<void> {
  const find = () => db.getOptional<Task>("SELECT * FROM tasks WHERE id = ?", [id]);
  let task = await find();
  if (!task && done && from) {
    const [eventId, day] = from.split("/");
    await materializeOccurrence(eventId, day);
    task = await find();
  }
  const next = done ? "completed" : "pending";
  // Deleted, in the trash, or already so: there is nothing left to do.
  if (!task || task.state === next || !["pending", "completed"].includes(task.state ?? "")) return;
  if (done) {
    const subtasks = await db.getAll<{ id: string }>("SELECT id FROM tasks WHERE parent_id = ? AND state = 'pending'", [id]);
    logLinkedEvents(task.title);
    for (const subtask of subtasks) setTaskState(subtask.id, next, at);
  }
  setTaskState(id, next, at);
}

async function applyAll(): Promise<void> {
  const { actions } = await DashWidget.actions();
  if (actions.length === 0) return;
  // An edit still in memory must land first, or the rows read below are old.
  await flushAllUpdates();
  // Oldest first: an event's next task follows from when the one before was done.
  for (const { key, value, at, from } of actions.sort((a, b) => a.at - b.at)) {
    const [kind, id] = key.split(":");
    try {
      if (kind === "task") await applyTask(id, value === true, new Date(at), from);
      else if (kind === "mood") await setDailyRating(id, value as number | null);
      await flushAllUpdates();
      // Logs it on its event before a later tap moves that event on.
      if (from) await materializeDueEvents();
      await DashWidget.saved({ key, at });
    } catch (error) {
      logger.error("Failed to save a widget tap", error);
    }
  }
}

let applying: Promise<void> = Promise.resolve();

/** Saves the taps made on widgets, one run at a time. A failed one stays for the next run. */
export function applyWidgetActions(): Promise<void> {
  applying = applying.then(applyAll).catch((error) => logger.error("Failed to read widget taps", error));
  return applying;
}

/** Writes what is still in memory. Android may end Dash at any moment from here on. */
function saveForPause(): void {
  // Titles and other single fields save when they lose the focus, so take it.
  const field = document.activeElement;
  if (field instanceof HTMLElement && (field.matches("input, textarea") || field.closest(".ref-field"))) field.blur();
  void flushAllBlockDocumentPersisters();
  void flushForPause();
  void leaveApp();
}

declare global {
  interface Window {
    /** `MainActivity` calls this the moment Dash leaves the screen. */
    dashPause?: () => void;
  }
}

/** Keeps the widgets current and saves their taps while Dash runs. Call once the database is open. Android only. */
export function startWidgets(): void {
  if (!IS_ANDROID_BUILD) return;
  window.dashPause = saveForPause;
  // A reload with a locked note open leaves the screen hidden from screenshots.
  void setScreenPrivate(false).catch(() => {});
  void applyWidgetActions();
  void DashWidget.addListener("action", () => void applyWidgetActions());
  // Android can hold back a page it has paused, so look again on return.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void applyWidgetActions();
  });
  for (const { kind, tables, throttleMs } of WATCHED) {
    const refresh = () => void DashWidget.refresh({ kind }).catch((e) => logger.warn("Widget refresh failed", e));
    refresh();
    db.onChangeWithCallback({ onChange: refresh }, { tables, throttleMs });
  }
}
