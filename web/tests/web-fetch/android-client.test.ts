/// <reference types="vitest/globals" />

/** The Android side: the same lookups through the native plugin, never through `/api`. */
const h = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@capacitor/core", () => ({ registerPlugin: () => ({ get: h.get }) }));
vi.mock("@/lib/shared/storage-mode", () => ({ IS_ANDROID_BUILD: true }));

import { fetchImageBytes, fetchPageHtml, fetchPageMetadata } from "@/lib/web-fetch/client";

const answer = (text: string, contentType: string, extra = {}) => ({ status: 200, contentType, base64: Buffer.from(text).toString("base64"), complete: true, ...extra });
beforeEach(() => {
  h.get.mockReset();
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("no server here"); }));
});
afterEach(() => vi.unstubAllGlobals());

it("reads a page natively, with its accents, over https", async () => {
  h.get.mockResolvedValue(answer("<head><title>Café</title></head>", "text/html"));
  expect((await fetchPageMetadata("http://example.com/"))?.title).toBe("Café");
  expect(h.get.mock.calls[0][0].url).toBe("https://example.com/");
});

it("returns an image, but not a cut one, a page, or an error", async () => {
  h.get.mockResolvedValueOnce(answer("png", "image/png; x=1"));
  const blob = await fetchImageBytes("https://example.com/a.png");
  expect([blob?.type, await blob?.text()]).toEqual(["image/png", "png"]);
  h.get.mockResolvedValueOnce(answer("png", "image/png", { complete: false }));
  expect(await fetchImageBytes("https://example.com/a.png")).toBeNull();
  h.get.mockResolvedValueOnce(answer("<html>", "text/html"));
  expect(await fetchImageBytes("https://example.com/a.png")).toBeNull();
  h.get.mockResolvedValueOnce(answer("", "image/png", { status: 404 }));
  expect(await fetchImageBytes("https://example.com/a.png")).toBeNull();
});

it("never asks for a private host, and takes a failure as nothing found", async () => {
  expect(await fetchImageBytes("https://192.168.0.1/a.png")).toBeNull();
  expect(await fetchPageMetadata("http://localhost/")).toBeNull();
  expect(h.get).not.toHaveBeenCalled();
  h.get.mockRejectedValue(new Error("offline"));
  expect((await fetchPageMetadata("https://example.com/"))?.title).toBeFalsy();
});

it("reads a whole page in the encoding it names, in its answer or in itself", async () => {
  const latin = (text: string, type: string) => ({ ...answer("", type), base64: Buffer.from(text, "latin1").toString("base64") });
  h.get.mockResolvedValueOnce(latin("<p>Café</p>", "text/html; charset=ISO-8859-1"));
  expect(await fetchPageHtml("https://example.com/")).toEqual({ html: "<p>Café</p>" });
  h.get.mockResolvedValueOnce(latin('<meta charset="windows-1252"><p>Café</p>', "text/html"));
  expect((await fetchPageHtml("https://example.com/"))?.html).toContain("Café");
  h.get.mockResolvedValueOnce(answer("<p>Café</p>", "text/html; charset=nonsense"));
  expect((await fetchPageHtml("https://example.com/"))?.html).toContain("Café");
  expect(h.get.mock.calls[0][0].stopAtHead).toBe(false);
});

it("tells a page that isn't there from no answer at all", async () => {
  h.get.mockResolvedValueOnce(answer("", "text/html", { status: 404 }));
  expect(await fetchPageHtml("https://example.com/")).toEqual({ html: "" });
  h.get.mockResolvedValueOnce(answer("%PDF", "application/pdf"));
  expect(await fetchPageHtml("https://example.com/a.pdf")).toEqual({ html: "" });
  h.get.mockRejectedValueOnce(new Error("offline"));
  expect(await fetchPageHtml("https://example.com/")).toBeNull();
});
