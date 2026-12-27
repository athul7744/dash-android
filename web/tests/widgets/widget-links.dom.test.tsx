import { act, render } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ android: true, push: vi.fn(), capture: vi.fn(), open: undefined as undefined | ((d: { route: string }) => void), remove: vi.fn() }));
vi.mock("next/navigation", () => { const router = { push: h.push }; return { useRouter: () => router }; });
vi.mock("@/components/capture/CaptureProvider", () => ({ useCapture: () => h.capture }));
vi.mock("@/lib/shared/storage-mode", () => ({ get IS_ANDROID_BUILD() { return h.android; } }));
vi.mock("@/lib/shared/widget", () => ({
  DashWidget: { addListener: async (_: string, listener: typeof h.open) => { h.open = listener; return { remove: h.remove }; } },
}));

import { WidgetLinks } from "@/components/capture/WidgetLinks";

beforeEach(() => { vi.clearAllMocks(); h.android = true; h.open = undefined; window.history.replaceState(null, "", "/"); });

it("opens capture when a widget started Dash with it, and only once", () => {
  window.history.replaceState(null, "", "/?capture=1");
  const { unmount } = render(<WidgetLinks />);
  expect(h.capture).toHaveBeenCalledTimes(1);
  expect(window.location.search).toBe("");
  unmount(); render(<WidgetLinks />);
  expect(h.capture).toHaveBeenCalledTimes(1);
});

it("goes to a route, or opens capture in place, while Dash runs", () => {
  render(<WidgetLinks />);
  act(() => h.open!({ route: "/tasks?new=1" }));
  expect(h.push).toHaveBeenCalledWith("/tasks?new=1");
  act(() => h.open!({ route: "/?capture=1" }));
  expect(h.push).toHaveBeenCalledTimes(1);
  expect(h.capture).toHaveBeenCalledTimes(1);
});

it("does nothing on the web", () => {
  h.android = false; window.history.replaceState(null, "", "/?capture=1");
  render(<WidgetLinks />);
  expect(h.capture).not.toHaveBeenCalled();
  expect(h.open).toBeUndefined();
});
