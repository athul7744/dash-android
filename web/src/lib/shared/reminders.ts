import { registerPlugin } from "@capacitor/core";

/**
 * Reminders the phone makes itself (`Reminders.kt`): tasks due today, a nudge
 * when nothing is logged, and the quote of the day. The settings are kept on the native side, which works
 * while Dash is closed. Clock times are "HH:mm".
 */
export interface ReminderSettings {
  tasks: boolean;
  tasksAt: string;
  time: boolean;
  timeFrom: string;
  timeTo: string;
  quote: boolean;
  quoteAt: string;
}

export interface ReminderState extends ReminderSettings {
  /** Android lets Dash show notifications. */
  allowed: boolean;
  /** Android lets Dash wake at a set minute. Without it a reminder can come up to an hour late. */
  exact: boolean;
}

interface RemindersPlugin {
  get(): Promise<ReminderState>;
  set(options: Partial<ReminderSettings>): Promise<ReminderState>;
  /** Asks the user, unless Android has stopped asking. */
  allow(): Promise<ReminderState>;
  openSettings(options: { page: "notifications" | "exact" }): Promise<void>;
}

export const Reminders = registerPlugin<RemindersPlugin>("Reminders");
