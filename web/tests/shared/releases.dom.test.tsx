/// <reference types="vitest/globals" />

/** The notice of a newer Android app: when GitHub is asked, and what is said. */

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({ fetch: vi.fn(), open: vi.fn() }));
vi.mock("@/lib/shared/storage-mode", async (original) => ({ ...(await original<object>()), IS_ANDROID_BUILD: true }));
vi.mock("@/lib/shared/widget", () => ({ DashWidget: { version: async () => ({ version: "1.1" }) } }));

import { ReleaseWatcher } from "@/components/ReleaseWatcher";
import { UpdatesSection } from "@/components/settings/UpdatesSection";
import { ToastProvider } from "@/components/toast/ToastProvider";
import { isNewer } from "@/lib/shared/releases";

const PAGE = "https://github.com/athul7744/dash-android/releases/latest";
const latest = (tag: unknown, ok = true) => h.fetch.mockResolvedValue({ ok, status: ok ? 200 : 403, json: async () => ({ tag_name: tag }) });
const openDash = () => render(<ToastProvider><ReleaseWatcher /></ToastProvider>);
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  vi.stubGlobal("fetch", h.fetch);
  vi.stubGlobal("open", h.open);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  latest("v1.2");
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it.each([["v1.2", "1.1", true], ["1.10", "1.9", true], ["2", "1.9.9", true], ["1.1.1", "1.1", true], ["1.1", "1.1", false], ["1.1.0", "1.1", false], ["1.0", "1.1", false]])("compares %s with %s", (a, b, newer) => {
  expect(isNewer(a, b)).toBe(newer);
});

it("tells of a newer version and opens its page, once a day", async () => {
  const { unmount } = openDash();
  fireEvent.click(await screen.findByRole("button", { name: "Get it" }));
  expect(h.open).toHaveBeenCalledWith(PAGE, "_blank", "noopener");
  unmount();
  openDash();
  await settle();
  expect(h.fetch).toHaveBeenCalledTimes(1);
  localStorage.setItem("release-checked", String(Date.now() - 25 * 3_600_000));
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  await waitFor(() => expect(h.fetch).toHaveBeenCalledTimes(2));
});

it("says nothing when this is the newest, and asks again after a failure", async () => {
  latest("v1.1");
  openDash();
  await settle();
  expect(screen.queryByText(/is out/)).toBeNull();
  localStorage.clear();
  latest(null, false);
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  await settle();
  expect(localStorage.getItem("release-checked")).toBeNull();
});

it("asks nothing when turned off, or with no screen", async () => {
  localStorage.setItem("release-notice", "off");
  openDash().unmount();
  localStorage.clear();
  window.history.replaceState(null, "", "/background");
  openDash();
  await settle();
  expect(h.fetch).not.toHaveBeenCalled();
});

it("lists what each version brought, up to the one installed", async () => {
  render(<ToastProvider><UpdatesSection /></ToastProvider>);
  await screen.findByText("You have 1.1.");
  fireEvent.click(screen.getByRole("button", { name: /What's new/ }));
  expect(await screen.findByText("You have Dash 1.1")).toBeTruthy();
  expect(screen.getAllByRole("heading", { level: 3 }).map((h3) => h3.firstChild!.textContent)).toEqual(["1.1", "1.0"]);
  expect(h.fetch).not.toHaveBeenCalled();
});

it("checks from Settings, and remembers the switch", async () => {
  render(<ToastProvider><UpdatesSection /></ToastProvider>);
  expect(await screen.findByText("You have 1.1.")).toBeTruthy();
  fireEvent.click(screen.getByRole("switch", { name: "Tell me about new versions" }));
  expect(localStorage.getItem("release-notice")).toBe("off");
  latest("v1.1");
  fireEvent.click(screen.getByRole("button", { name: /Check for updates/ }));
  expect(await screen.findByText("You have the newest version.")).toBeTruthy();
  h.fetch.mockRejectedValue(new Error("offline"));
  fireEvent.click(screen.getByRole("button", { name: /Check for updates/ }));
  expect(await screen.findByText(/Couldn't reach GitHub/)).toBeTruthy();
  latest("v1.2");
  fireEvent.click(screen.getByRole("button", { name: /Check for updates/ }));
  fireEvent.click(await screen.findByRole("button", { name: /Get Dash 1.2/ }));
  expect(h.open).toHaveBeenCalledWith(PAGE, "_blank", "noopener");
});
