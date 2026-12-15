// Pulls name, description, colours and an icon for every catalog app from its own
// web app manifest, and stores the result in the repo so builds work offline.
//
//   node scripts/sync.mjs            refresh everything (apps that fail keep their last good data)
//   node scripts/sync.mjs excalidraw refresh only the given ids
//   node scripts/sync.mjs --strict   exit 1 if any app could not be refreshed
//
// Output: data/resolved.json and src/static/icons/apps/<id>.<ext>
// Manifest contents are untrusted input: everything is validated and later HTML-escaped.
import { readFile, writeFile, mkdir } from "node:fs/promises";

const ROOT = new URL("../", import.meta.url);
const UA = { "user-agent": "Mozilla/5.0 (compatible; WebAppBay-sync; +https://webappbay.com)" };
const strict = process.argv.includes("--strict");
const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));

const apps = JSON.parse(await readFile(new URL("data/apps.json", ROOT), "utf8"));
let resolved = {};
try { resolved = JSON.parse(await readFile(new URL("data/resolved.json", ROOT), "utf8")); } catch {}
await mkdir(new URL("src/static/icons/apps/", ROOT), { recursive: true });

const clean = (s, max) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "");
const hex = (s) => (typeof s === "string" && /^#[0-9a-f]{3,8}$/i.test(s.trim()) ? s.trim().toLowerCase() : "");

// Magic-byte sniffing: never trust the declared type. SVG is skipped on purpose, a
// self-hosted SVG would run scripts if someone opened it directly on our origin.
function sniff(buf) {
  if (buf.length > 8 && buf.readUInt32BE(0) === 0x89504e47) return "png";
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length > 12 && buf.toString("latin1", 0, 4) === "RIFF" && buf.toString("latin1", 8, 12) === "WEBP") return "webp";
  return null;
}

function iconScore(i) {
  const purposes = String(i.purpose || "any").split(/\s+/);
  if (!purposes.includes("any")) return -1; // maskable/monochrome-only icons look wrong in a tile
  const sizes = String(i.sizes || "").split(/\s+/).map((s) => parseInt(s, 10)).filter(Boolean);
  const size = sizes.length ? Math.max(...sizes) : 0;
  if (/svg/i.test(i.type || "") || /\.svg(\?|$)/i.test(i.src || "")) return -1;
  if (/x-icon|\.ico(\?|$)/i.test(i.type + i.src)) return -1;
  // Prefer the smallest icon that is still sharp on a 2x display (>=128), then bigger ones.
  if (size >= 128) return 1000 - Math.abs(size - 256);
  return size; // fall back to the biggest small icon
}

async function getJson(url) {
  const r = await fetch(url, { redirect: "manual", headers: UA, signal: AbortSignal.timeout(20000) });
  if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
  return JSON.parse(await r.text());
}

async function syncOne(app) {
  const mu = new URL(app.manifest);
  const m = await getJson(mu);
  const out = {
    name: clean(m.name || m.short_name, 80),
    description: clean(m.description, 300),
    themeColor: hex(m.theme_color),
    backgroundColor: hex(m.background_color),
    display: clean(m.display, 20),
    lang: clean(m.lang, 12),
    origin: new URL(app.url).origin,
    icon: resolved[app.id]?.icon || "",
  };

  // Fallback description from the homepage <meta name="description">
  if (!out.description) {
    try {
      const html = await (await fetch(app.url, { headers: UA, signal: AbortSignal.timeout(15000) })).text();
      const md = html.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i);
      out.description = clean(md?.[1]?.replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"'), 300);
    } catch {}
  }

  const candidates = (m.icons || [])
    .map((i) => ({ i, s: iconScore(i) }))
    .filter((c) => c.s >= 0 && c.i.src)
    .sort((a, b) => b.s - a.s);
  for (const { i } of candidates) {
    try {
      const r = await fetch(new URL(i.src, mu), { headers: UA, signal: AbortSignal.timeout(20000) });
      if (!r.ok) continue;
      const buf = Buffer.from(await r.arrayBuffer());
      const ext = sniff(buf);
      if (!ext || buf.length > 600 * 1024) continue;
      await writeFile(new URL(`src/static/icons/apps/${app.id}.${ext}`, ROOT), buf);
      out.icon = `/icons/apps/${app.id}.${ext}`;
      break;
    } catch {}
  }
  return out;
}

let failed = 0;
for (const app of apps) {
  if (only.length && !only.includes(app.id)) continue;
  try {
    resolved[app.id] = await syncOne(app);
    const r = resolved[app.id];
    console.log(`ok    ${app.id.padEnd(22)} ${r.name} | icon:${r.icon ? "yes" : "NO"} | desc:${r.description ? "yes" : "no"}`);
  } catch (e) {
    failed++;
    console.error(`FAIL  ${app.id}: ${e.message} (keeping previous data${resolved[app.id] ? "" : ": NONE"})`);
  }
}
// Drop entries for apps that are no longer in the catalog.
const ids = new Set(apps.map((a) => a.id));
for (const k of Object.keys(resolved)) if (!ids.has(k)) delete resolved[k];

const sorted = Object.fromEntries(Object.entries(resolved).sort(([a], [b]) => a.localeCompare(b)));
await writeFile(new URL("data/resolved.json", ROOT), JSON.stringify(sorted, null, 2) + "\n");
console.log(`\n${Object.keys(sorted).length} apps resolved, ${failed} failed.`);
if (strict && failed) process.exit(1);
