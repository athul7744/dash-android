import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), add: vi.fn(async () => "n9"), drop: vi.fn(), read: vi.fn(), toast: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push, replace: mocks.replace }) }));
vi.mock("@/lib/notes/add-pictures", () => ({ addPicturesToNote: mocks.add }));
vi.mock("@/lib/shared/shared-pictures", () => ({ readSharedPictures: mocks.read, dropSharedPictures: mocks.drop }));
vi.mock("@/lib/shared/capture-actions", () => ({ captureResultHref: ({ itemId }: { itemId: string }) => `/notes/${itemId}` }));
vi.mock("@/hooks/use-notes", () => ({ useAllNotePages: () => ({ pages: [{ id: "n1", title: "Trip" }, { id: "n2", title: "Recipes" }] }) }));
vi.mock("@/components/toast/ToastProvider", () => ({ useToast: () => ({ toast: mocks.toast }) }));

import { SharedPictures } from "@/components/capture/SharedPictures";

const FILES = [new File(["x"], "shot.png", { type: "image/png" })];
const show = async () => {
  render(<SharedPictures shareId="5" title="" text="From the walk" />);
  await act(async () => {});
};
const press = async (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = () => "blob:shot";
  URL.revokeObjectURL = () => {};
  mocks.read.mockResolvedValue(FILES);
});

it("saves to a new note only when told to, then lets the phone's copy go", async () => {
  await show();
  expect(screen.getByRole("img", { name: "shot.png" }).getAttribute("src")).toBe("blob:shot");
  expect(mocks.add).not.toHaveBeenCalled();
  await press("Save to Notes");
  expect(mocks.add).toHaveBeenCalledWith({ title: "Picture" }, FILES, "From the walk");
  expect(mocks.drop).toHaveBeenCalledWith("5");
  expect(screen.getByRole("button", { name: /Open Notes/ }).getAttribute("href")).toBe("/notes/n9");
});

it("saves to a note you pick", async () => {
  await show();
  await press("A note I have");
  expect(screen.getByRole("button", { name: "Save to Notes" })).toHaveProperty("disabled", true);
  fireEvent.change(screen.getByRole("textbox", { name: "Find a note" }), { target: { value: "tri" } });
  expect(screen.queryByRole("button", { name: "Recipes" })).toBeNull();
  await press("Trip");
  await press("Save to Notes");
  expect(mocks.add).toHaveBeenCalledWith({ id: "n1" }, FILES, "From the walk");
});

it("keeps the form and the pictures when saving fails", async () => {
  mocks.add.mockRejectedValueOnce(new Error("no room"));
  await show();
  await press("Save to Notes");
  expect(mocks.toast).toHaveBeenCalledOnce();
  expect(mocks.drop).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Save to Notes" })).toHaveProperty("disabled", false);
});

it("leaves nothing for Back to return to", async () => {
  await show();
  await press("Save to Notes");
  await press("Done");
  expect(mocks.replace).toHaveBeenCalledWith("/");
  expect(mocks.push).not.toHaveBeenCalled();
});

it("says so when the pictures are gone", async () => {
  mocks.read.mockResolvedValue(null);
  await show();
  expect(screen.getByRole("alert").textContent).toContain("gone");
});
