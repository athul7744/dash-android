/// <reference types="vitest/globals" />

/** Reading a page's details, the same on the web's server and in the Android app. */
import { fetchableUrl, readPageMetadata, type ReadText } from "@/lib/web-fetch/page-metadata";

const page = (text: string, contentType = "text/html; charset=utf-8") => ({ contentType, text });
const target = new URL("https://example.com/post");

describe("fetchableUrl", () => {
  it.each(["ftp://example.com", "http://localhost:3000", "https://192.168.1.1/x.png", "http://127.0.0.1", "nonsense", ""])("refuses %s", (url) => {
    expect(fetchableUrl(url)).toBeNull();
  });
  it("takes an ordinary address", () => expect(fetchableUrl("https://example.com/a?b=1")?.href).toBe("https://example.com/a?b=1"));
});

describe("readPageMetadata", () => {
  it("reads a page that describes itself in one request", async () => {
    const read = vi.fn<ReadText>(async () => page('<head><meta property="og:title" content="Post"><meta property="og:image" content="https://example.com/i.png"></head>'));
    expect(await readPageMetadata(target, read)).toMatchObject({ title: "Post", image: "https://example.com/i.png", host: "example.com" });
    expect(read).toHaveBeenCalledTimes(1);
    expect(read.mock.calls[0][2]).toEqual({ stopAtHead: true });
  });

  it("asks a known provider when the page gave little, even if it couldn't be read", async () => {
    const video = new URL("https://www.youtube.com/watch?v=abc");
    const read: ReadText = async (url) => {
      if (url === video.href) throw new Error("timeout");
      return page('{"title":"A video","thumbnail_url":"https://i.ytimg.com/a.jpg"}', "application/json");
    };
    expect(await readPageMetadata(video, read)).toMatchObject({ title: "A video", image: "https://i.ytimg.com/a.jpg" });
  });

  it("doesn't follow a page to a private host", async () => {
    const read = vi.fn<ReadText>(async () => page('<head><title>T</title><link rel="alternate" type="application/json+oembed" href="http://192.168.1.1/admin"></head>'));
    expect((await readPageMetadata(target, read)).title).toBe("T");
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("gives only the host for a file or an error page", async () => {
    expect(await readPageMetadata(target, async () => page("%PDF", "application/pdf"))).toEqual({ host: "example.com" });
    expect(await readPageMetadata(target, async () => null)).toEqual({ host: "example.com" });
  });
});
