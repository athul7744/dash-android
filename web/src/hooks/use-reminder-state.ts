"use client";

import { useEffect, useState } from "react";

import { logger } from "@/lib/shared/logger";
import { Reminders, type ReminderState } from "@/lib/shared/reminders";

/** The reminders' settings and what Android allows, on Android only. Null until they are read. */
export function useReminderState() {
  const [state, setState] = useState<ReminderState | null>(null);

  // Android's own settings pages change this too, so read it again on return.
  useEffect(() => {
    let active = true;
    const read = () => {
      if (document.visibilityState !== "visible") return;
      Reminders.get().then((now) => active && setState(now)).catch((error) => logger.error("Reading reminders failed:", error));
    };
    read();
    document.addEventListener("visibilitychange", read);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", read);
    };
  }, []);

  return [state, setState] as const;
}
