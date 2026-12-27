import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ stored: null as string | null, tell: () => {}, choose: vi.fn(), stop: vi.fn(async () => {}), retry: vi.fn(async () => {}) }));
vi.mock("@/lib/backup/daily", () => ({
  onDailyBackupChange: (tell: () => void) => { h.tell = tell; return () => {}; },
  storedDaily: () => h.stored, parseDaily: (s: string | null) => (s ? JSON.parse(s) : null),
  chooseDailyPlace: h.choose, stopDailyBackup: h.stop, retryDailyBackup: h.retry,
}));
vi.mock("@/lib/backup/backup", () => ({ lastBackup: () => null }));
vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("@/lib/supabase/client", () => ({}));
vi.mock("@/lib/cloud-switch/switch", () => ({}));

import { BackupSection } from "@/components/settings/BackupSection";

const show = () => { render(<BackupSection />); fireEvent.click(screen.getByRole("button", { name: /Daily backup/ })); };
beforeEach(() => { vi.clearAllMocks(); h.stored = null; });

it("starts off, and shows the place once one is chosen", async () => {
  h.choose.mockImplementation(async () => { h.stored = '{"uri":"u","place":"Drive","savedAt":"2026-12-27T10:00:00Z","missing":2}'; act(() => h.tell()); });
  show();
  fireEvent.click(screen.getByRole("button", { name: "Choose where" }));
  expect(await screen.findByText(/one file on Drive/)).toBeTruthy();
  expect(screen.getByText(/2 files aren't on this device/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Turn off" }));
  await waitFor(() => expect(h.stop).toHaveBeenCalled());
});

it("shows why a backup failed and tries again", async () => {
  h.stored = '{"uri":"u","place":"Drive","failure":{"at":"2026-12-27T10:00:00Z","reason":"The file may have been deleted."}}';
  show();
  expect(screen.getByRole("alert").textContent).toBe("The file may have been deleted.");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(h.retry).toHaveBeenCalled());
});

it("says when a place can't be used", async () => {
  h.choose.mockRejectedValue(new Error("Choose another."));
  show();
  fireEvent.click(screen.getByRole("button", { name: "Choose where" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Choose another.");
});
