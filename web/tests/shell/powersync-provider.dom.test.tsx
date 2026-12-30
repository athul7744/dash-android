/// <reference types="vitest/globals" />

/** What the provider starts once the database is open. */

import { StrictMode } from "react";
import { render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({ startWidgets: vi.fn(), startBackground: vi.fn() }));
vi.mock("@/lib/powersync/db", () => ({ db: {}, initLocal: async () => {}, connectCloud: async () => {} }));
vi.mock("@/lib/shared/widget", () => ({ startWidgets: h.startWidgets }));
vi.mock("@/lib/shared/background", () => ({ startBackground: h.startBackground }));
vi.mock("@/components/AppBootSkeleton", () => ({ AppBootSkeleton: () => null }));

import { PowerSyncProvider } from "@/components/powersync-provider";

it("starts the widgets and the background work once, though React runs the effect twice", async () => {
  render(<StrictMode><PowerSyncProvider>ready</PowerSyncProvider></StrictMode>);
  await screen.findByText("ready");
  await Promise.resolve();
  expect(h.startWidgets).toHaveBeenCalledTimes(1);
  expect(h.startBackground).toHaveBeenCalledTimes(1);
});
