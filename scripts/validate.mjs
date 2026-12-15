// Validates every catalog entry against the rules the Web Install API enforces
// for installing another origin's app by manifest URL.
//
//   node scripts/validate.mjs          check only (exit 1 on any failure)
//   node scripts/validate.mjs --fix    also fill in a missing/stale manifestId
//
// Rules checked (see Chrome's install-web-app guide):
//   - manifest URL is https, no credentials, answers 200 with NO redirect
//   - Content-Type is a JSON type
//   - start_url has the same origin as the manifest URL
//   - manifest has a name and at least one icon
//   - if the manifest has no `id`, the catalog entry must carry the
//     processed id as `manifestId` (start_url resolved against the manifest
//     URL, fragment removed, query kept)
import { readFile, writeFile } from "node:fs/promises";

const FILE = new URL("../data/apps.json", import.meta.url);
const fix = process.argv.includes("--fix");
const apps = JSON.parse(await readFile(FILE, "utf8"));
const categories = new Set(JSON.parse(await readFile(new URL("../data/categories.json", import.meta.url), "utf8")).map((c) => c.id));

let failed = 0;
let changed = false;
const seen = new Set();

function fail(app, msg) {
  failed++;
  console.error(`FAIL  ${app.id ?? "?"}: ${msg}`);
}

for (const app of apps) {
  for (const k of ["id", "category", "url", "manifest"]) {
    if (typeof app[k] !== "string" || !app[k]) fail(app, `missing field "${k}"`);
  }
  if (typeof app.desc?.en !== "string" || !app.desc.en) fail(app, "missing desc.en");
  if (!categories.has(app.category)) fail(app, `unknown category "${app.category}"`);
  if (seen.has(app.id)) fail(app, "duplicate id");
  seen.add(app.id);

  let mu;
  try {
    mu = new URL(app.manifest);
  } catch {
    fail(app, "manifest is not a valid URL");
    continue;
  }
  if (mu.protocol !== "https:") { fail(app, "manifest must be https"); continue; }
  if (mu.username || mu.password) { fail(app, "manifest URL must not contain credentials"); continue; }

  let res;
  try {
    res = await fetch(mu, { redirect: "manual", headers: { "user-agent": "WebAppBay-validator" } });
  } catch (e) {
    fail(app, `manifest unreachable (${e.message})`);
    continue;
  }
  if (res.status !== 200) { fail(app, `manifest returned HTTP ${res.status} (redirects are not allowed)`); continue; }
  const ct = res.headers.get("content-type") ?? "";
  if (!/json/i.test(ct)) fail(app, `Content-Type "${ct}" is not JSON`);

  let m;
  try {
    m = JSON.parse(await res.text());
  } catch {
    fail(app, "manifest is not valid JSON");
    continue;
  }
  if (!m.name && !m.short_name) fail(app, "manifest has no name");
  if (!Array.isArray(m.icons) || m.icons.length === 0) fail(app, "manifest has no icons");
  if (!m.start_url) { fail(app, "manifest has no start_url"); continue; }

  const start = new URL(m.start_url, mu);
  if (start.origin !== mu.origin) fail(app, `start_url origin ${start.origin} differs from manifest origin ${mu.origin}`);

  if (m.id) {
    if (app.manifestId) fail(app, "manifest has its own id, remove manifestId from the catalog entry");
  } else {
    start.hash = "";
    const processed = start.href;
    if (app.manifestId !== processed) {
      if (fix) {
        app.manifestId = processed;
        changed = true;
        console.log(`FIXED ${app.id}: manifestId = ${processed}`);
      } else {
        fail(app, `manifest has no id; manifestId should be ${processed} (got ${app.manifestId ?? "nothing"})`);
      }
    }
  }
  if (!failed) console.log(`ok    ${app.id}`);
}

if (changed) await writeFile(FILE, JSON.stringify(apps, null, 2) + "\n");
if (failed) {
  console.error(`\n${failed} problem(s) found.`);
  process.exit(1);
}
console.log(`\nAll ${apps.length} apps valid.`);
