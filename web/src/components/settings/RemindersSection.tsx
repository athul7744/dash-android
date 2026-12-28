"use client";

import { useEffect, useState } from "react";
import { AlarmClock, BellOff, ListTodo, Quote, Timer } from "lucide-react";

import { useToast } from "@/components/toast/ToastProvider";
import { Switch } from "@/components/ui/switch";
import { logger } from "@/lib/shared/logger";
import { Reminders, type ReminderSettings, type ReminderState } from "@/lib/shared/reminders";

import { ROW, RowAction, Rows, RowText, SettingsSection } from "./rows";

function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <input
      type="time"
      aria-label={label}
      value={value}
      // Clearing the picker gives an empty value; the old time stays.
      onChange={(event) => event.target.value && onChange(event.target.value)}
      className="h-10 rounded-full bg-muted px-3.5 text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring"
    />
  );
}

/** Android only: the reminders the phone makes, and what Android must allow for them. */
export function RemindersSection() {
  const [state, setState] = useState<ReminderState | null>(null);
  const [refused, setRefused] = useState(false);
  const { toast } = useToast();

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

  const change = async (next: Partial<ReminderSettings>) => {
    try {
      if ((next.tasks || next.time || next.quote) && !state?.allowed) {
        const asked = await Reminders.allow();
        setState(asked);
        setRefused(!asked.allowed);
        if (!asked.allowed) return;
      }
      setState(await Reminders.set(next));
    } catch (error) {
      logger.error("Changing reminders failed:", error);
      toast({ kind: "failed", message: "Couldn't change the reminder." });
    }
  };

  const on = Boolean(state?.tasks || state?.time || state?.quote);

  return (
    <SettingsSection title="Reminders">
      <Rows>
        <div className={ROW}>
          <RowText icon={ListTodo} label="Tasks due today" hint="Once a day, with anything overdue." />
          <Switch aria-label="Tasks due today" checked={state?.tasks ?? false} disabled={!state} onCheckedChange={(tasks) => void change({ tasks })} />
        </div>
        {state?.tasks ? (
          <div className={ROW}>
            <span className="flex-1 pl-[33px] text-muted-foreground">At</span>
            <TimeField label="Remind about tasks at" value={state.tasksAt} onChange={(tasksAt) => void change({ tasksAt })} />
          </div>
        ) : null}
        <div className={ROW}>
          <RowText icon={Timer} label="Log your time" hint="Every 2 hours, if you logged nothing in them." />
          <Switch aria-label="Log your time" checked={state?.time ?? false} disabled={!state} onCheckedChange={(time) => void change({ time })} />
        </div>
        {state?.time ? (
          <div className={ROW}>
            <span className="flex-1 pl-[33px] text-muted-foreground">Between</span>
            <TimeField label="First time reminder" value={state.timeFrom} onChange={(timeFrom) => void change({ timeFrom })} />
            <TimeField label="Last time reminder" value={state.timeTo} onChange={(timeTo) => void change({ timeTo })} />
          </div>
        ) : null}
        <div className={ROW}>
          <RowText icon={Quote} label="Quote of the day" hint="Once a day, from the quotes you saved." />
          <Switch aria-label="Quote of the day" checked={state?.quote ?? false} disabled={!state} onCheckedChange={(quote) => void change({ quote })} />
        </div>
        {state?.quote ? (
          <div className={ROW}>
            <span className="flex-1 pl-[33px] text-muted-foreground">At</span>
            <TimeField label="Show the quote at" value={state.quoteAt} onChange={(quoteAt) => void change({ quoteAt })} />
          </div>
        ) : null}
        {state && !state.allowed && (on || refused) ? (
          <RowAction icon={BellOff} label="Allow notifications" hint="Android blocks them for Dash, so no reminder can show." onClick={() => void Reminders.openSettings({ page: "notifications" })} />
        ) : null}
        {state?.allowed && on && !state.exact ? (
          <RowAction icon={AlarmClock} label="Remind on time" hint="They can come up to an hour late. Allow alarms to fix that." onClick={() => void Reminders.openSettings({ page: "exact" })} />
        ) : null}
      </Rows>
    </SettingsSection>
  );
}
