/// <reference types="vitest/globals" />

/** Settings → Reminders, over a stand-in for the phone's half. */

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

import type { ReminderState } from "@/lib/shared/reminders";

const h = vi.hoisted(() => ({ state: {} as ReminderState, answer: true, set: vi.fn(), allow: vi.fn(), openSettings: vi.fn(async () => {}) }));
vi.mock("@capacitor/core", () => ({
  registerPlugin: () => ({
    get: async () => ({ ...h.state }),
    set: h.set.mockImplementation(async (next: Partial<ReminderState>) => ({ ...Object.assign(h.state, next) })),
    allow: h.allow.mockImplementation(async () => ({ ...Object.assign(h.state, { allowed: h.answer }) })),
    openSettings: h.openSettings,
  }),
}));

import { RemindersSection } from "@/components/settings/RemindersSection";
import { ToastProvider } from "@/components/toast/ToastProvider";

const OFF: ReminderState = { tasks: false, tasksAt: "09:00", time: false, timeFrom: "10:00", timeTo: "22:00", quote: false, quoteAt: "08:00", allowed: true, exact: true };
const show = async (state: Partial<ReminderState> = {}) => {
  h.state = { ...OFF, ...state };
  render(<ToastProvider><RemindersSection /></ToastProvider>);
  await waitFor(() => expect(toggle("Tasks due today").hasAttribute("data-disabled")).toBe(false));
};
const toggle = (name: string) => screen.getByRole("switch", { name });

beforeEach(() => {
  vi.clearAllMocks();
  h.answer = true;
});

it("turns a reminder on and sets its time", async () => {
  await show();
  expect(screen.queryByLabelText("Remind about tasks at")).toBeNull();
  fireEvent.click(toggle("Tasks due today"));
  const at = await screen.findByLabelText("Remind about tasks at");
  expect(h.allow).not.toHaveBeenCalled();
  fireEvent.change(at, { target: { value: "" } });
  fireEvent.change(at, { target: { value: "07:30" } });
  await waitFor(() => expect(h.state).toMatchObject({ tasks: true, tasksAt: "07:30", time: false }));
  expect(h.set).toHaveBeenCalledTimes(2);
});

it("turns the quote of the day on, with permission, at its own time", async () => {
  await show({ allowed: false });
  fireEvent.click(toggle("Quote of the day"));
  fireEvent.change(await screen.findByLabelText("Show the quote at"), { target: { value: "06:45" } });
  await waitFor(() => expect(h.state).toMatchObject({ quote: true, quoteAt: "06:45", tasks: false, time: false }));
  expect(h.allow).toHaveBeenCalledTimes(1);
});

it("asks for permission first, and stays off when refused", async () => {
  h.answer = false;
  await show({ allowed: false });
  expect(screen.queryByRole("button", { name: /Allow notifications/ })).toBeNull();
  fireEvent.click(toggle("Log your time"));
  await waitFor(() => expect(h.allow).toHaveBeenCalledTimes(1));
  expect(h.set).not.toHaveBeenCalled();
  expect(toggle("Log your time").getAttribute("aria-checked")).toBe("false");
  fireEvent.click(screen.getByRole("button", { name: /Allow notifications/ }));
  expect(h.openSettings).toHaveBeenCalledWith({ page: "notifications" });
});

it("offers exact alarms only while a reminder is on, and notices when they are allowed", async () => {
  await show({ time: true, exact: false });
  fireEvent.click(screen.getByRole("button", { name: /Remind on time/ }));
  expect(h.openSettings).toHaveBeenCalledWith({ page: "exact" });
  h.state.exact = true;
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  await waitFor(() => expect(screen.queryByRole("button", { name: /Remind on time/ })).toBeNull());
});
