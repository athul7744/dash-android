/// <reference types="vitest/globals" />

/** The connection, in a word, in every header. */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({ status: {} as object, mode: "cloud" }));
vi.mock("@powersync/react", () => ({ useStatus: () => h.status }));
vi.mock("@/hooks/use-search-index", () => ({ useSearchIndexProgress: () => ({ status: "ready", done: 0, total: 0 }) }));
vi.mock("@/hooks/use-storage-mode", () => ({ useStorageMode: () => h.mode }));
vi.mock("@/lib/powersync/db", () => ({ reconnectCloud: vi.fn() }));

import { SyncIndicator } from "@/components/SyncIndicator";

afterEach(() => { cleanup(); h.mode = "cloud"; });

describe("the sync status", () => {
  it.each([
    ["Connected", { connected: true, lastSyncedAt: new Date() }],
    ["Connecting", { connected: false, connecting: true }],
    ["Offline", { connected: false }],
    // Retrying after a failure is still offline, not a new hope every few seconds.
    ["Offline", { connected: false, connecting: true, dataFlowStatus: { downloadError: new Error("no network") } }],
  ])("reads %s in a header", (word, status) => {
    h.status = status;
    render(<SyncIndicator compact />);
    expect(screen.getByRole("button", { name: `Sync: ${word}` }).textContent).toBe(word);
  });

  it("keeps its name where only the dot fits", () => {
    h.status = { connected: true };
    render(<SyncIndicator dotOnly />);
    expect(screen.getByRole("button", { name: "Sync: Connected" }).textContent).toBe("");
  });

  it("shows the connection's details when it syncs", async () => {
    h.status = { connected: true };
    render(<SyncIndicator />);
    fireEvent.click(screen.getByRole("button", { name: "Sync: Connected" }));
    expect(await screen.findByText("Raw status")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reconnect" })).toBeTruthy();
  });

  it("says Local and shows only the search index when nothing syncs", async () => {
    h.mode = "offline";
    h.status = { connected: false };
    render(<SyncIndicator />);
    fireEvent.click(screen.getByRole("button", { name: "Sync: Local" }));
    expect((await screen.findByText("Search index")).parentElement?.textContent).toBe("Search indexready");
    expect(screen.queryByText("Sync status")).toBeNull();
    expect(screen.queryByText("Raw status")).toBeNull();
    expect(screen.queryByRole("button", { name: "Reconnect" })).toBeNull();
  });
});
