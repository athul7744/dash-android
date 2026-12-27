import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ open: vi.fn(), restore: vi.fn(async () => {}), make: vi.fn(), discard: vi.fn(async () => {}), here: [] as { id: string }[] }));
vi.mock("@/lib/backup/backup", () => ({ openBackup: h.open, restoreBackup: h.restore, makeBackup: h.make, discardBackupFiles: h.discard }));
vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("@/lib/supabase/client", () => ({}));
vi.mock("@/lib/cloud-switch/switch", () => ({ readDeviceRows: async () => rows({ tasks: h.here }) }));

import { BackupDialog, RestoreDialog } from "@/components/settings/BackupDialogs";
import { SYNCED_TABLES } from "@/lib/cloud-switch/merge-plan";

const rows = (some: object) => ({ ...Object.fromEntries(SYNCED_TABLES.map((t) => [t, []])), ...some });
const backup = { createdAt: "2026-12-26T10:00:00Z", rows: rows({ tasks: [{ id: "1" }, { id: "2" }], attachments: [{ id: "a" }] }), files: [] };
beforeEach(() => { vi.clearAllMocks(); h.here = [{ id: "x" }]; });
const choose = async () => {
  const view = render(<RestoreDialog open onOpenChange={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Choose a backup" }));
  await waitFor(() => expect(h.open).toHaveBeenCalled());
  return view;
};

it("shows both sides, and restores only after a yes", async () => {
  h.open.mockResolvedValue(backup);
  await choose();
  expect(await screen.findByText("2 tasks and 1 file")).toBeTruthy();
  expect(screen.getByText("1 task")).toBeTruthy();
  expect(screen.getByText(/1 file isn't in the backup/)).toBeTruthy();
  expect(h.restore).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Replace and restore" }));
  await waitFor(() => expect(h.restore).toHaveBeenCalled());
});

it("doesn't warn on an empty device, and clears the unpacked copy when closed", async () => {
  h.here = [];
  h.open.mockResolvedValue(backup);
  const view = await choose();
  expect(await screen.findByRole("button", { name: "Restore" })).toBeTruthy();
  expect(screen.queryByText(/can't undo/)).toBeNull();
  view.unmount();
  expect(h.discard).toHaveBeenCalled();
});

it("says why a file can't be used", async () => {
  h.open.mockRejectedValue(new Error("This isn't a Dash backup."));
  await choose();
  expect((await screen.findByRole("alert")).textContent).toBe("This isn't a Dash backup.");
});

it("goes back to the start when no place was chosen, and names files it left out", async () => {
  h.make.mockResolvedValueOnce({ saved: false, missing: 0 }).mockResolvedValueOnce({ saved: true, missing: 2 });
  render(<BackupDialog open onOpenChange={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Choose where" }));
  await waitFor(() => expect(h.make).toHaveBeenCalledTimes(1));
  fireEvent.click(await screen.findByRole("button", { name: "Choose where" }));
  expect(await screen.findByText(/2 files aren't on this device/)).toBeTruthy();
});
