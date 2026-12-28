/// <reference types="vitest/globals" />

/** Rules the native widgets repeat in Kotlin. If one changes here, its copy must follow. */

import { readFileSync } from "node:fs";

import { v5 as uuidv5 } from "uuid";

import { EVENTS_KEY } from "@/lib/events/events";
import { dueOccurrence, type EventSchedule } from "@/lib/events/schedule";
import { SYSTEM_PAGE_NAMESPACE, systemPageId } from "@/lib/notes/system-pages";
import { pickDailyQuote } from "@/lib/quotes/daily";
import type { Quote } from "@/lib/quotes/quotes";
import { ITEM_COLOR_PALETTE } from "@/lib/shared/item-colors";

const NATIVE = "../android/app/src/main/kotlin/com/athul/dash";

function toHex([l, c, h]: number[]): string {
  const a = c * Math.cos((h * Math.PI) / 180), b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3, M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3, S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S]
    .map((v) => Math.min(1, Math.max(0, v)))
    .map((v) => Math.round((v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055) * 255).toString(16).padStart(2, "0"))
    .join("");
}

it("has every item colour in Palette.kt", () => {
  const css = readFileSync("node_modules/tailwindcss/theme.css", "utf8");
  const fillHex = (cell: string) => {
    const name = cell.split(" ")[0].slice("bg-".length);
    if (name.startsWith("[")) return name.slice(2, -1);
    const [, l, c, h] = css.match(new RegExp(`--color-${name}: oklch\\(([\\d.]+)% ([\\d.]+) ([\\d.]+)\\)`))!;
    return toHex([Number(l) / 100, Number(c), Number(h)]);
  };
  const wanted = Object.entries(ITEM_COLOR_PALETTE).map(([name, { hex, cell }]) => `put("${name}", 0xff${hex.slice(1)}, 0xff${fillHex(cell)})`);
  expect(readFileSync(`${NATIVE}/Palette.kt`, "utf8").match(/put\("[^)]+\)/g)).toEqual(wanted);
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
 * last day made, the last day logged, then the day due and its task's id.
 */
it("finds the event tasks the native side is tested against", () => {
  const day = (key: string) => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d, 15); };
  const lines = readFileSync("tests/widgets/due-events.csv", "utf8").trim().split(/\r?\n/);
  expect(lines.length).toBeGreaterThan(100);
  for (const line of lines) {
    const [today, freq, a, b, daysBefore, lastKey, last, ...wanted] = line.split(",");
    const schedule = {
      once: { freq, date: a }, weekly: { freq, weekday: +a }, monthly: { freq, day: +a }, yearly: { freq, month: +a, day: +b }, interval: { freq, days: +a },
    }[freq] as EventSchedule;
    const due = dueOccurrence({ schedule, daysBefore: +daysBefore, lastMaterializedKey: lastKey || null, lastOccurrence: last ? day(last) : null }, day(today));
    expect([line, due?.key ?? "", due ? uuidv5(`event-1:${due.key}`, SYSTEM_PAGE_NAMESPACE) : ""]).toEqual([line, ...wanted]);
  }
});

it("finds the events page where EventLogicTest.kt does", () => {
  expect(systemPageId("user-1", "event", EVENTS_KEY)).toBe("aff9af76-c527-548f-aeaa-8c812fb52e92");
});
