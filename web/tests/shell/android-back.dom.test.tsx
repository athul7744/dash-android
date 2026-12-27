import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ android: true }));
vi.mock("@/lib/shared/storage-mode", () => ({ get IS_ANDROID_BUILD() { return h.android; } }));

import { AndroidBack } from "@/components/AndroidBack";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

const back = () => { let closed: boolean | undefined; act(() => { closed = window.dashBack!(); }); return closed; };

beforeEach(() => {
  h.android = true;
  // jsdom lays nothing out.
  vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
});

it("closes the top dialog first, then the one below, then leaves back to Android", async () => {
  render(<>
    <AndroidBack />
    <Dialog defaultOpen><DialogContent><DialogTitle>Lower</DialogTitle>
      <Dialog defaultOpen><DialogContent><DialogTitle>Upper</DialogTitle><input aria-label="field" /></DialogContent></Dialog>
    </DialogContent></Dialog>
  </>);
  await screen.findByText("Upper");
  expect(back()).toBe(true);
  await waitFor(() => expect(screen.queryByText("Upper")).toBeNull());
  expect(screen.getByText("Lower")).toBeTruthy();
  expect(back()).toBe(true);
  await waitFor(() => expect(screen.queryByText("Lower")).toBeNull());
  expect(back()).toBe(false);
});

it("is not there on the web", () => {
  h.android = false;
  render(<AndroidBack />);
  expect(window.dashBack).toBeUndefined();
});
