// Tiny static server for local testing. http://localhost is a secure context,
// so navigator.install() is available. Run: node scripts/dev.mjs [port]
import { createServer } from "node:http";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const build = () => spawnSync(process.execPath, [fileURLToPath(new URL("./build.mjs", import.meta.url))], { stdio: "inherit" });
build();
const root = fileURLToPath(new URL("../dist/", import.meta.url));
// Rebuild on every page request so edits to data/, src/ show up on refresh.
const port = Number(process.argv[2]) || 8080;
const types = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png",
};
const blocked = [];

createServer(async (req, res) => {
  try {
    if (req.headers.accept?.includes("text/html")) build();
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    const file = normalize(join(root, p));
    const rel = file.slice(root.length).split(sep)[0];
    if (!file.startsWith(root) || blocked.includes(rel)) throw new Error("forbidden");
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
    res.end(body);
  } catch {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("Not found");
  }
}).listen(port, () => console.log(`http://localhost:${port}`));
