// Serves the static export with the same path rules as RouteMapper.kt.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(process.argv[2]);
const port = Number(process.argv[3] ?? 4173);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".txt": "text/x-component", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png", ".woff2": "font/woff2" };

function map(p) {
  if (p === "/") return "/index.html";
  if (p.startsWith("/_next/")) return p;
  const m = /^\/(notes|day|events|tags|read)\/([^/]+)(\/.*)?$/.exec(p);
  if (m && !m[2].startsWith("__next.")) return `/${m[1]}/_${m[3] ?? (m[2].endsWith(".txt") ? ".txt" : ".html")}`;
  return path.posix.basename(p).includes(".") ? p : `${p}.html`;
}

createServer(async (req, res) => {
  const mapped = map(decodeURIComponent(new URL(req.url, "http://x").pathname));
  const file = path.join(root, mapped);
  try {
    if (!file.startsWith(root)) throw new Error("outside root");
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }).end(body);
  } catch {
    console.log("404", req.url, "->", mapped);
    res.writeHead(404).end();
  }
}).listen(port, "127.0.0.1", () => console.log(`http://localhost:${port}`));
