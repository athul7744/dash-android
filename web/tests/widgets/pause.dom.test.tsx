/// <reference types="vitest/globals" />

/** What is saved the moment Android takes Dash off the screen. */

import { fireEvent, render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({ log: [] as string[] }));
vi.mock("@/lib/shared/storage-mode", () => ({ IS_ANDROID_BUILD: true }));
vi.mock("@capacitor/core", () => ({
  registerPlugin: () => ({ actions: async () => ({ actions: [] }), addListener: async () => {}, refresh: async () => {}, saved: async () => {} }),
}));
vi.mock("@/lib/powersync/db", () => ({ db: { onChangeWithCallback: () => {} } }));
vi.mock("@/lib/shared/debounced-update", () => ({ flushForPause: async () => void h.log.push("fields") }));
vi.mock("@/lib/notes/editor/block-persister", () => ({ flushAllBlockDocumentPersisters: async () => void h.log.push("notes") }));

import { onBeforeClose, openSession, sessionKeys } from "@/lib/encryption/session";
import { startWidgets } from "@/lib/shared/widget";

it("commits the title being typed, writes notes and fields, then shuts locked notes", async () => {
  render(<input aria-label="Title" onBlur={(event) => h.log.push(`title ${event.target.value}`)} />);
  startWidgets();
  const title = screen.getByRole("textbox", { name: "Title" });
  title.focus();
  fireEvent.change(title, { target: { value: "Half" } });
  openSession("notes", new Map());
  const stop = onBeforeClose("notes", () => h.log.push("locked notes"));
  h.log.length = 0;
  window.dashPause!();
  expect(h.log).toEqual(["title Half", "notes", "fields", "locked notes"]);
  await vi.waitFor(() => expect(sessionKeys("notes")).toBeNull());
  stop();
});
