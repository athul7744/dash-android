import { render } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ theme: undefined as string | undefined, android: true, setStyle: vi.fn(async () => {}) }));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: h.theme }) }));
vi.mock("@capacitor/core", () => ({ SystemBars: { setStyle: h.setStyle }, SystemBarsStyle: { Dark: "DARK", Light: "LIGHT" } }));
vi.mock("@/lib/shared/storage-mode", () => ({ get IS_ANDROID_BUILD() { return h.android; } }));

import { SystemBarsTheme } from "@/components/SystemBarsTheme";

beforeEach(() => { vi.clearAllMocks(); h.android = true; h.theme = undefined; });

it("follows Dash's own theme once it is known", () => {
  const { rerender } = render(<SystemBarsTheme />);
  expect(h.setStyle).not.toHaveBeenCalled();
  h.theme = "dark"; rerender(<SystemBarsTheme />);
  expect(h.setStyle).toHaveBeenLastCalledWith({ style: "DARK" });
  h.theme = "light"; rerender(<SystemBarsTheme />);
  expect(h.setStyle).toHaveBeenLastCalledWith({ style: "LIGHT" });
});

it("does nothing on the web", () => {
  h.android = false; h.theme = "dark";
  render(<SystemBarsTheme />);
  expect(h.setStyle).not.toHaveBeenCalled();
});
