/// <reference types="vitest/globals" />

/** Rules the native widgets repeat in Kotlin. If one changes here, its copy must follow. */

import { readFileSync } from "node:fs";

import { differenceInCalendarDays } from "date-fns";
import { v5 as uuidv5 } from "uuid";

import { EVENTS_KEY } from "@/lib/events/events";
import { dueOccurrence, type EventSchedule } from "@/lib/events/schedule";
import { SYSTEM_PAGE_NAMESPACE, systemPageId } from "@/lib/notes/system-pages";
import { pickDailyQuote } from "@/lib/quotes/daily";
import type { Quote } from "@/lib/quotes/quotes";
import { ITEM_COLOR_PALETTE } from "@/lib/shared/item-colors";
import { remindTimes } from "@/lib/tasks/remind-plan";

const NATIVE = "../android/app/src/main/kotlin/com/athul/dash";

it("has every item colour in Palette.kt", () => {
  const wanted = Object.entries(ITEM_COLOR_PALETTE).map(([name, { hex }]) => `put("${name}", 0xff${hex.slice(1)})`);
  expect(readFileSync(`${NATIVE}/Palette.kt`, "utf8").match(/put\("[^)]+\)/g)).toEqual(wanted);
});

it("draws the same D in the app, the launcher, a notification and the browser tab", () => {
  const tiles = (file: string) => readFileSync(file, "utf8").match(/M[\d,]+h[^"M]+z/g)?.map((d) => d.trim());
  const wanted = tiles("src/components/shell/DashIcon.ts");
  expect(wanted).toHaveLength(4);
  const drawable = "../android/app/src/main/res/drawable";
  for (const file of [`${drawable}/ic_launcher_foreground.xml`, `${drawable}/ic_notification.xml`, "public/icon.svg", "src/app/icon.svg"]) expect(tiles(file), file).toEqual(wanted);
});

/** WidgetLogicTest.kt reads the same file. Each line: date, quotes, how many of the first are favorites, the pick. */
it("picks the quotes the native widget is tested against", () => {
  const lines = readFileSync("tests/widgets/daily-quotes.csv", "utf8").trim().split(/\r?\n/);
  expect(lines.length).toBeGreaterThan(50);
  for (const line of lines) {
    const [date, count, favorites, pick] = line.split(",");
    const [y, m, d] = date.split("-").map(Number);
    const quotes = Array.from({ length: Number(count) }, (_, i) => ({ id: String(i), favorite: i < Number(favorites) }) as Quote);
    expect(pickDailyQuote(quotes, new Date(y, m - 1, d, 12))?.id, line).toBe(pick);
  }
});

/**
 * EventLogicTest.kt reads the same file. Each line: today, schedule, lead days, the
 * last day made, the last day logged, then the day due and its task's id, and in some the
 * day skipped through.
 */
it("finds the event tasks the native side is tested against", () => {
  const day = (key: string) => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d, 15); };
  const lines = readFileSync("tests/widgets/due-events.csv", "utf8").trim().split(/\r?\n/);
  expect(lines.length).toBeGreaterThan(100);
  for (const line of lines) {
    const [today, freq, a, b, daysBefore, lastKey, last, key, id, skipped] = line.split(",");
    const schedule = {
      once: { freq, date: a }, weekly: { freq, weekday: +a }, monthly: { freq, day: +a }, yearly: { freq, month: +a, day: +b }, interval: { freq, days: +a },
    }[freq] as EventSchedule;
    const due = dueOccurrence({ schedule, daysBefore: +daysBefore, lastMaterializedKey: lastKey || null, lastOccurrence: last ? day(last) : null, skippedThrough: skipped || null }, day(today));
    expect([line, due?.key ?? "", due ? uuidv5(`event-1:${due.key}`, SYSTEM_PAGE_NAMESPACE) : ""]).toEqual([line, key, id]);
  }
});

/** ReminderLogicTest.kt reads the same file. Each line: days ahead of the first, days between, then how many days ahead each one is. */
it("reminds of a task on the days the native side is tested against", () => {
  const due = new Date(2027, 0, 15);
  for (const line of readFileSync("tests/widgets/remind-days.csv", "utf8").trim().split(/\r?\n/)) {
    const [start, every, days] = line.split(",");
    const times = remindTimes({ start: +start, every: +every, at: "09:30" }, due);
    expect(times.map((time) => differenceInCalendarDays(due, time)).join(" "), line).toBe(days);
    expect(times.every((time) => time.getHours() === 9 && time.getMinutes() === 30)).toBe(true);
  }
});

it("finds the events page where EventLogicTest.kt does", () => {
  expect(systemPageId("user-1", "event", EVENTS_KEY)).toBe("aff9af76-c527-548f-aeaa-8c812fb52e92");
});
