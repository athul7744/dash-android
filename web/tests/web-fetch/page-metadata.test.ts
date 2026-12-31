/// <reference types="vitest/globals" />

/** Reading a page's details, the same on the web's server and in the Android app. */
import { fetchableUrl, readPageMetadata, type ReadText } from "@/lib/web-fetch/page-metadata";

const page = (text: string, contentType = "text/html; charset=utf-8") => ({ contentType, text });
const target = new URL("https://example.com/post");

describe("fetchableUrl", () => {
  it.each([
    "ftp://example.com", "nonsense", "", "http://localhost:3000", "http://localhost./", "https://192.168.1.1/x.png", "http://127.0.0.1", "http://2130706433/", "http://169.254.169.254/latest",
    "http://[::1]:3000/", "http://[::]/", "http://[fc00::1]/", "http://[fd00::1]/", "http://[fe80::1]/", "http://[::ffff:127.0.0.1]/", "http://[::ffff:10.0.0.1]/",
  ])("refuses %s", (url) => {
    expect(fetchableUrl(url)).toBeNull();
  });
  it.each(["https://example.com/a?b=1", "https://fcbarcelona.com/", "https://fdic.gov/", "https://february.com/", "https://feathericons.com/", "http://8.8.8.8/", "http://[2606:4700::1111]/"])("takes %s", (url) =>
    expect(fetchableUrl(url)?.href).toBe(url));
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
