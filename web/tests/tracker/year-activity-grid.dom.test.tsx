import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const LOG = { id: "l1", activity_name: "Work", start_timestamp: "2026-03-04T09:00:00+00:00" };
const TYPE = { id: "a1", name: "Work", color: "indigo", category: "productive" };
const NONE = { events: [], byDay: new Map() };
const LOGS = [LOG];
const TYPES = [TYPE];
vi.mock("@powersync/react", () => ({ useQuery: (sql: string) => ({ data: sql.includes("time_logs") ? LOGS : TYPES, isLoading: false }) }));
vi.mock("@/hooks/use-highlights", () => ({ useHighlightDays: () => NONE }));
vi.mock("@/hooks/use-tags", () => ({ useAllTags: () => ({ tags: [], isLoading: false }) }));
vi.mock("@/components/day/HighlightDialog", () => ({ HighlightDialog: () => null }));
vi.mock("@/lib/powersync/db", () => ({ db: { execute: vi.fn(), writeTransaction: vi.fn() } }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
// Takes any drawing call and does nothing.
const PEN = new Proxy({}, { get: () => () => {}, set: () => true });
HTMLCanvasElement.prototype.getContext = (() => PEN) as unknown as typeof HTMLCanvasElement.prototype.getContext;

import { YearActivityGrid } from "@/components/tracker/YearActivityGrid";

it("numbers every hour, and every day under its month", () => {
  const { container } = render(<YearActivityGrid year={2026} />);
  const hours = [...container.querySelectorAll("thead th")].slice(1).map((th) => th.textContent);
  expect(hours).toEqual(Array.from({ length: 24 }, (_, hour) => String(hour)));

  const days = [...container.querySelectorAll("tbody tr")].map((row) => row.firstElementChild!.textContent);
  expect(days).toHaveLength(365);
  expect(days.slice(0, 31)).toEqual(["Jan", ...Array.from({ length: 30 }, (_, i) => String(i + 2))]);
  expect(days.every(Boolean)).toBe(true);
});
