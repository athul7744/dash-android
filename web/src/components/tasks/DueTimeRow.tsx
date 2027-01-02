"use client";

import { useEffect, useState } from "react";
import { AlarmClock, X } from "lucide-react";

import { useReminderState } from "@/hooks/use-reminder-state";
import { logger } from "@/lib/shared/logger";
import { Reminders } from "@/lib/shared/reminders";
import { IS_ANDROID_BUILD } from "@/lib/shared/storage-mode";

/** The time a task is due, under its calendar. The Android app reminds at it, so there it also says what Android holds back. */
export function DueTimeRow({ time, onChange }: { time: string | null; onChange: (time: string | null) => void }) {
  return (
    <div className="sticky bottom-0 border-t border-border bg-popover px-3">
      <div className="flex h-11 items-center gap-2.5 text-sm">
        <AlarmClock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <label htmlFor="due-time" className="flex-1">{IS_ANDROID_BUILD ? "Due at, with a reminder" : "Due at"}</label>
        <input
          id="due-time"
          type="time"
          value={time ?? ""}
          onChange={(event) => onChange(event.target.value || null)}
          className="h-9 rounded-full bg-muted px-3 text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        {time ? (
          <button type="button" onClick={() => onChange(null)} aria-label="Remove the time" className="relative -mr-1.5 grid size-8 place-items-center rounded-full text-muted-foreground outline-none after:absolute after:-inset-1.5 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
            <X className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>
      {IS_ANDROID_BUILD && time ? <ReminderAccess /> : null}
    </div>
  );
}

/** Asks for notifications once there is a time to remind at, and offers Android's own page for what is still missing. */
export function ReminderAccess() {
  const [state, setState] = useReminderState();
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    let active = true;
    Reminders.allow()
      .then((now) => active && setState(now))
      .catch((error) => logger.error("Asking for notifications failed:", error))
      .finally(() => active && setAsked(true));
    return () => {
      active = false;
    };
  }, [setState]);

  if (!asked || !state || (state.allowed && state.exact)) return null;
  return (
    <button
      type="button"
      onClick={() => void Reminders.openSettings({ page: state.allowed ? "exact" : "notifications" })}
      className="flex min-h-11 w-full max-w-64 items-center gap-2 rounded-lg text-left text-[13px] leading-snug text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex-1">{state.allowed ? "It can come up to an hour late." : "Android blocks Dash’s notifications."}</span>
      <span className="font-semibold text-foreground underline underline-offset-4">{state.allowed ? "Fix" : "Allow"}</span>
    </button>
  );
}
