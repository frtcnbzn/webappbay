// Static site generator: catalog + translations -> dist/ (offline, deterministic).
//   node scripts/build.mjs
// Pages (every language): home, /c/<category>/, /app/<id>/. English lives at the root,
// other languages under /<code>/. Also sitemap.xml, robots.txt, 404.html, apps.css.
// All catalog/manifest text is untrusted: it only ever reaches the output through esc()
// or JSON.stringify with "<" escaped.
import { readFile, writeFile, mkdir, rm, cp, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";

const ROOT = new URL("../", import.meta.url);
const SITE = "https://webappbay.com";
const OUT = new URL("dist/", ROOT);
const rd = async (p) => JSON.parse(await readFile(new URL(p, ROOT), "utf8"));

const LANGS = [
  { code: "en", hreflang: "en", og: "en_US", dir: "ltr" },
  { code: "tr", hreflang: "tr", og: "tr_TR", dir: "ltr" },
  { code: "de", hreflang: "de", og: "de_DE", dir: "ltr" },
  { code: "fr", hreflang: "fr", og: "fr_FR", dir: "ltr" },
  { code: "es", hreflang: "es", og: "es_ES", dir: "ltr" },
  { code: "it", hreflang: "it", og: "it_IT", dir: "ltr" },
  { code: "pt", hreflang: "pt", og: "pt_BR", dir: "ltr" },
  { code: "ru", hreflang: "ru", og: "ru_RU", dir: "ltr" },
  { code: "ar", hreflang: "ar", og: "ar_AR", dir: "rtl" },
  { code: "ja", hreflang: "ja", og: "ja_JP", dir: "ltr" },
  { code: "ko", hreflang: "ko", og: "ko_KR", dir: "ltr" },
  { code: "zh", hreflang: "zh-CN", og: "zh_CN", dir: "ltr" },
];

const catsMeta = await rd("data/categories.json");
const appsRaw = await rd("data/apps.json");
const resolved = await rd("data/resolved.json");
const T = {};
for (const l of LANGS) T[l.code] = await rd(`src/i18n/${l.code}.json`);
for (const l of LANGS) for (const k of Object.keys(T.en)) if (!(k in T[l.code])) throw new Error(`i18n ${l.code} is missing "${k}"`);

// ---------- helpers ----------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => (k in v ? v[k] : `{${k}}`));
const fold = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i").toLowerCase();
const ldjson = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;
const prefix = (l) => (l === "en" ? "" : `/${l}`);
const paths = {
  home: (l) => `${prefix(l)}/`,
  cat: (l, id) => `${prefix(l)}/c/${id}/`,
  app: (l, id) => `${prefix(l)}/app/${id}/`,
};
const hexOk = (s) => (/^#[0-9a-f]{6}$/i.test(s || "") ? s.toLowerCase() : "");
const hash = async (f) => createHash("sha1").update(await readFile(new URL(f, ROOT))).digest("hex").slice(0, 8);

// ---------- data model ----------
const catIds = catsMeta.map((c) => c.id);
const apps = appsRaw.map((a) => {
  const r = resolved[a.id];
  if (!r) throw new Error(`no resolved data for ${a.id}; run node scripts/sync.mjs`);
  return {
    ...a,
    name: a.name || r.name,
    icon: r.icon || "/icons/icon-192.png",
    accent: hexOk(r.themeColor) || hexOk(r.backgroundColor),
    source: r.description || "",
    host: new URL(a.url).host,
  };
});
// "Featured" order: round-robin across categories so the home grid is varied.
const byCat = Object.fromEntries(catIds.map((c) => [c, apps.filter((a) => a.category === c)]));
const featured = [];
for (let i = 0; featured.length < apps.length; i++) for (const c of catIds) if (byCat[c][i]) featured.push(byCat[c][i]);
featured.forEach((a, i) => (a.rank = i));
const descOf = (a, l) => a.desc[l] ?? a.desc.en;
const descLang = (a, l) => (a.desc[l] ? l : "en");

const ASSET_V = { css: await hash("src/static/styles.css"), js: await hash("src/static/app.js"), th: await hash("src/static/theme.js") };

// ---------- svg sprite ----------
const SPRITE = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>
<symbol id="i-heart" viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.7 5 6 5c2 0 3.4 1 4.4 2.5h3.2C14.6 6 16 5 18 5c3.3 0 5.1 3.4 3.6 6.8C19.5 16.4 12 21 12 21z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></symbol>
<symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="m20 20-3.5-3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol>
<symbol id="i-globe" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18" fill="none" stroke="currentColor" stroke-width="2"/></symbol>
<symbol id="i-theme" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor"/></symbol>
<symbol id="i-share" viewBox="0 0 24 24"><path d="M12 15V3m0 0L8 7m4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="i-download" viewBox="0 0 24 24"><path d="M12 3v12m0 0-4-4m4 4 4-4M5 20h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="i-ext" viewBox="0 0 24 24"><path d="M14 4h6v6m0-6L10 14M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="i-check" viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="i-logo" viewBox="0 0 32 32"><defs><linearGradient id="lg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4f46e5"/><stop offset="1" stop-color="#7c3aed"/></linearGradient></defs><rect width="32" height="32" rx="8" fill="url(#lg)"/><path d="M14.5 7h3v9h3.2L16 21l-4.7-5h3.2z" fill="#fff"/><path d="M8.5 22h15v2.5h-15z" fill="#fff"/></symbol>
</defs></svg>`;
const ico = (n, cls = "") => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${n}"/></svg>`;

// ---------- components ----------
function card(a, l) {
  const t = T[l];
  const dl = descLang(a, l);
  const q = fold([a.name, a.desc.en, a.desc.tr, t["cat_" + a.category], a.id].join(" "));
  const mid = a.manifestId ? ` data-manifest-id="${esc(a.manifestId)}"` : "";
  return `<article class="card a-${esc(a.id)}" data-id="${esc(a.id)}" data-cat="${esc(a.category)}" data-name="${esc(fold(a.name))}" data-rank="${a.rank}" data-q="${esc(q)}">
<div class="card-head"><img class="icon" src="${esc(a.icon)}" width="56" height="56" alt="" loading="lazy" decoding="async">
<div class="card-title"><h3><a href="${paths.app(l, a.id)}">${esc(a.name)}</a></h3><span class="tag c-${esc(a.category)}">${esc(t["cat_" + a.category])}</span></div>
<button type="button" class="fav js-only" data-fav="${esc(a.id)}" aria-pressed="false" aria-label="${esc(t.fav_add)}" title="${esc(t.fav_add)}">${ico("heart")}</button></div>
<p class="desc"${dl !== l ? ` lang="${dl}" dir="ltr"` : ""}>${esc(descOf(a, l))}</p>
<div class="actions"><button type="button" class="btn primary js-install" data-manifest="${esc(a.manifest)}"${mid} data-name="${esc(a.name)}">${ico("download")}<span>${esc(t.install)}</span></button>
<a class="btn ghost open" href="${esc(a.url)}" target="_blank" rel="noopener">${esc(t.open)}${ico("ext")}</a></div>
</article>`;
}

function chips(l, active) {
  const t = T[l];
  const one = (href, label, id, on) => `<a class="chip${on ? " is-active" : ""}" href="${href}" data-cat="${id}"${on ? ' aria-current="page"' : ""}>${id !== "all" ? `<i class="dot c-${id}"></i>` : ""}${esc(label)}</a>`;
  return `<nav class="chips" aria-label="${esc(t.categories)}">${one(paths.home(l), t.all, "all", active === "all")}${catIds.map((c) => one(paths.cat(l, c), t["cat_" + c], c, active === c)).join("")}<button type="button" class="chip js-only" id="fav-chip" aria-pressed="false">${ico("heart", "sm")}${esc(t.favorites)}</button></nav>`;
}

const supportNote = (t) => `<p class="support-note" role="note">${esc(t.unsupported)}</p>`;

function howSection(t) {
  return `<section class="how wrap"><h2>${esc(t.how_title)}</h2><ol class="steps">${[1, 2, 3]
    .map((i) => `<li><span class="num">${i}</span><h3>${esc(t[`how_${i}_t`])}</h3><p>${esc(t[`how_${i}_d`])}</p></li>`).join("")}</ol>
<p class="how-note">${ico("check", "sm")} ${esc(t.how_note)}</p><p class="how-req">${esc(t.how_req)}</p></section>`;
}

// ---------- page shell ----------
function shell({ l, title, desc, rel, body, ld = [], page }) {
  const t = T[l];
  const L = LANGS.find((x) => x.code === l);
  const url = (code) => SITE + rel(code);
  const alternates = LANGS.map((x) => `<link rel="alternate" hreflang="${x.hreflang}" href="${url(x.code)}">`).join("\n") + `\n<link rel="alternate" hreflang="x-default" href="${url("en")}">`;
  const suggest = Object.fromEntries(LANGS.map((x) => [x.code, { t: fmt(T[x.code].lang_suggest, { lang: T[x.code].lang_name }), b: T[x.code].lang_switch, x: T[x.code].dismiss }]));
  const clientT = {};
  for (const k of ["install", "open", "msg_ok", "msg_abort", "msg_invalid", "msg_fail", "msg_retry", "copied", "fav_add", "fav_remove", "no_results", "no_favorites", "apps_count", "share"]) clientT[k] = t[k];
  const cfg = { lang: l, site: SITE, t: clientT, suggest, page };
  const langList = LANGS.map((x) => `<li><a href="${rel(x.code)}" hreflang="${x.hreflang}" lang="${x.hreflang}" data-lang="${x.code}"${x.code === l ? ' aria-current="true"' : ""}>${esc(T[x.code].lang_name)}</a></li>`).join("");
  return `<!doctype html>
<html lang="${L.hreflang}" dir="${L.dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url(l)}">
${alternates}
<meta name="theme-color" content="#f6f7fb" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0b0c16" media="(prefers-color-scheme: dark)">
<meta name="color-scheme" content="light dark">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/icons/icon-192.png" sizes="192x192" type="image/png">
<link rel="apple-touch-icon" href="/icons/icon-180.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="WebAppBay">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url(l)}">
<meta property="og:image" content="${SITE}/icons/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="${L.og}">
${LANGS.filter((x) => x.code !== l).map((x) => `<meta property="og:locale:alternate" content="${x.og}">`).join("\n")}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${SITE}/icons/og.png">
<link rel="stylesheet" href="/styles.css?v=${ASSET_V.css}">
<link rel="stylesheet" href="/apps.css?v=${ASSET_V.apps}">
<script src="/theme.js?v=${ASSET_V.th}"></script>
<script src="/app.js?v=${ASSET_V.js}" defer></script>
${ld.map(ldjson).join("\n")}
</head>
<body class="page-${page}">
${SPRITE}
<a class="skip" href="#main">${esc(t.skip)}</a>
<header class="site"><div class="wrap bar">
<a class="brand" href="${paths.home(l)}" aria-label="WebAppBay">${`<svg class="logo" aria-hidden="true"><use href="#i-logo"/></svg>`}<span>WebAppBay</span></a>
<div class="tools">
<details class="lang"><summary class="icon-btn" aria-label="${esc(t.language)}">${ico("globe")}<span class="lang-code">${l.toUpperCase()}</span></summary><ul class="lang-list">${langList}</ul></details>
<button type="button" class="icon-btn" id="theme-btn" aria-label="${esc(t.theme)}" title="${esc(t.theme)}">${ico("theme")}</button>
</div></div></header>
<div id="lang-banner" class="banner" role="region" hidden><span id="lang-banner-text"></span> <a id="lang-banner-go" class="btn small primary" href="#"></a> <button type="button" class="btn small ghost" id="lang-banner-x"></button></div>
<main id="main">
${body}
</main>
<footer class="site"><div class="wrap"><p>${esc(t.footer_note)}</p>
<p class="foot-links">© ${new Date().getUTCFullYear()} WebAppBay · <a href="https://github.com/frtcnbzn/webappbay" rel="noopener">GitHub</a> · <a href="https://github.com/frtcnbzn/webappbay/issues/new?template=takedown.yml" rel="noopener">Owners: removal requests</a></p></div></footer>
<div id="toast" class="toast" role="status" aria-live="polite" hidden></div>
<script type="application/json" id="cfg">${JSON.stringify(cfg).replace(/</g, "\\u003c")}</script>
</body>
</html>
`;
}

const crumbLd = (l, items) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: SITE + it.path })),
});
const listLd = (l, list) => ({
  "@context": "https://schema.org",
  "@type": "ItemList",
  numberOfItems: list.length,
  itemListElement: list.map((a, i) => ({ "@type": "ListItem", position: i + 1, url: SITE + paths.app(l, a.id), name: a.name })),
});
const breadcrumbHtml = (t, items) => `<nav class="crumbs wrap" aria-label="${esc(t.breadcrumb)}"><ol>${items.map((it, i) => `<li>${i < items.length - 1 ? `<a href="${it.path}">${esc(it.name)}</a>` : `<span aria-current="page">${esc(it.name)}</span>`}</li>`).join("")}</ol></nav>`;

// ---------- pages ----------
const files = new Map(); // path -> content

function homePage(l) {
  const t = T[l];
  const body = `<section class="hero"><div class="wrap">
<p class="badge">${esc(t.hero_badge)}</p>
<h1>${esc(t.hero_title)}</h1>
<p class="lead">${esc(t.hero_sub)}</p>
<form class="search" role="search" action="${paths.home(l)}" method="get"><label class="sr" for="q">${esc(t.search_label)}</label>${ico("search")}<input id="q" name="q" type="search" placeholder="${esc(t.search_ph)}" autocomplete="off" enterkeyhint="search"><button class="btn primary" type="submit">${esc(t.search_btn)}</button></form>
<div class="hero-actions"><button type="button" class="btn ghost js-self" hidden>${ico("download")}<span>${esc(t.install_self)}</span></button></div>
</div></section>
${supportNote(t).replace('class="support-note"', 'class="support-note wrap-note"')}
<section class="toolbar"><div class="wrap">${chips(l, "all")}
<div class="tool-right"><label class="sort js-only"><span class="sr">${esc(t.sort_label)}</span><select id="sort"><option value="featured">${esc(t.sort_featured)}</option><option value="az">${esc(t.sort_az)}</option><option value="za">${esc(t.sort_za)}</option></select></label><span id="count" class="count" aria-live="polite">${esc(fmt(t.apps_count, { n: apps.length }))}</span></div></div></section>
<section class="wrap"><div class="grid" id="grid">${featured.map((a) => card(a, l)).join("\n")}</div>
<p id="empty" class="empty" hidden></p></section>
${howSection(t)}`;
  const ld = [
    { "@context": "https://schema.org", "@type": "WebSite", name: "WebAppBay", url: SITE + paths.home(l), inLanguage: LANGS.find((x) => x.code === l).hreflang,
      potentialAction: { "@type": "SearchAction", target: `${SITE}${paths.home(l)}?q={search_term_string}`, "query-input": "required name=search_term_string" } },
    listLd(l, featured),
  ];
  files.set(paths.home(l) + "index.html", shell({ l, title: t.home_title, desc: t.home_desc, rel: (c) => paths.home(c), body, ld, page: "home" }));
}

function catPage(l, c) {
  const t = T[l];
  const name = t["cat_" + c.id];
  const list = byCat[c.id];
  const crumbs = [{ name: t.breadcrumb_home, path: paths.home(l) }, { name, path: paths.cat(l, c.id) }];
  const body = `${breadcrumbHtml(t, crumbs)}
<section class="cat-hero"><div class="wrap"><h1><i class="dot lg c-${c.id}"></i>${esc(fmt(t.cat_h1, { category: name }))}</h1>
<p class="lead">${esc(fmt(t.cat_desc, { category: name }))}</p></div></section>
${supportNote(t).replace('class="support-note"', 'class="support-note wrap-note"')}
<section class="toolbar"><div class="wrap">${chips(l, c.id)}<div class="tool-right"><span id="count" class="count">${esc(fmt(t.apps_count, { n: list.length }))}</span></div></div></section>
<section class="wrap"><div class="grid" id="grid">${list.map((a) => card(a, l)).join("\n")}</div><p id="empty" class="empty" hidden></p></section>
${howSection(t)}`;
  const ld = [crumbLd(l, crumbs), { "@context": "https://schema.org", "@type": "CollectionPage", name, url: SITE + paths.cat(l, c.id), inLanguage: LANGS.find((x) => x.code === l).hreflang }, listLd(l, list)];
  files.set(paths.cat(l, c.id) + "index.html", shell({ l, title: fmt(t.cat_title, { category: name }), desc: fmt(t.cat_desc, { category: name }), rel: (x) => paths.cat(x, c.id), body, ld, page: "category" }));
}

function appPage(l, a) {
  const t = T[l];
  const cname = t["cat_" + a.category];
  const dl = descLang(a, l);
  const d = descOf(a, l);
  const crumbs = [{ name: t.breadcrumb_home, path: paths.home(l) }, { name: cname, path: paths.cat(l, a.category) }, { name: a.name, path: paths.app(l, a.id) }];
  const same = byCat[a.category].filter((x) => x.id !== a.id);
  const rel = [...same, ...featured.filter((x) => x.category !== a.category)].slice(0, 4);
  const mid = a.manifestId ? ` data-manifest-id="${esc(a.manifestId)}"` : "";
  const showSource = a.source && fold(a.source) !== fold(a.desc.en);
  const catMeta = catsMeta.find((x) => x.id === a.category);
  const body = `${breadcrumbHtml(t, crumbs)}
<article class="app-hero a-${esc(a.id)}" data-id="${esc(a.id)}"><div class="wrap app-head">
<img class="icon xl" src="${esc(a.icon)}" width="112" height="112" alt="${esc(a.name)}" decoding="async">
<div class="app-main"><h1>${esc(a.name)}</h1>
<p class="lead"${dl !== l ? ` lang="${dl}" dir="ltr"` : ""}>${esc(d)}</p>
<div class="actions big"><button type="button" class="btn primary lg js-install" data-manifest="${esc(a.manifest)}"${mid} data-name="${esc(a.name)}">${ico("download")}<span>${esc(t.install)}</span></button>
<a class="btn ghost lg open" href="${esc(a.url)}" target="_blank" rel="noopener">${esc(t.open_app)}${ico("ext")}</a>
<button type="button" class="btn ghost lg js-only" data-fav="${esc(a.id)}" aria-pressed="false" aria-label="${esc(t.fav_add)}">${ico("heart")}</button>
<button type="button" class="btn ghost lg js-only" id="share-btn" data-url="${SITE + paths.app(l, a.id)}" data-title="${esc(a.name)}">${ico("share")}<span>${esc(t.share)}</span></button></div>
${supportNote(t)}
</div></div></article>
<section class="wrap about"><h2>${esc(t.about)}</h2>
<dl class="meta"><div><dt>${esc(t.meta_category)}</dt><dd><a class="tag c-${esc(a.category)}" href="${paths.cat(l, a.category)}">${esc(cname)}</a></dd></div>
<div><dt>${esc(t.meta_website)}</dt><dd><a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.host)}</a></dd></div>
<div><dt>Web Install API</dt><dd class="ok">${ico("check", "sm")} ${esc(t.verified)}</dd></div></dl>
${showSource ? `<h3 class="src-h">${esc(t.about_source)}</h3><p class="src" lang="${esc(resolved[a.id].lang || "en")}">${esc(a.source)}</p>` : ""}
</section>
<section class="wrap related"><h2>${esc(fmt(t.related, { category: cname }))}</h2><div class="grid" id="grid">${rel.map((x) => card(x, l)).join("\n")}</div></section>
${howSection(t)}`;
  const ld = [
    crumbLd(l, crumbs),
    { "@context": "https://schema.org", "@type": "SoftwareApplication", name: a.name, description: d, url: SITE + paths.app(l, a.id), image: SITE + a.icon,
      applicationCategory: catMeta.schema, operatingSystem: "Web", inLanguage: LANGS.find((x) => x.code === l).hreflang, sameAs: [a.url] },
  ];
  files.set(paths.app(l, a.id) + "index.html", shell({ l, title: fmt(t.app_title, { name: a.name }), desc: fmt(t.app_desc, { name: a.name, desc: d }), rel: (x) => paths.app(x, a.id), body, ld, page: "app" }));
}

// apps.css: CSP forbids inline style="", so per-app/category accents are classes.
let css = "/* generated by scripts/build.mjs */\n";
for (const c of catsMeta) css += `.c-${c.id}{--hue:${Number(c.hue)}}\n`;
for (const a of apps) if (a.accent) css += `.a-${a.id}{--accent:${a.accent}}\n`;
await mkdir(OUT, { recursive: true });
ASSET_V.apps = createHash("sha1").update(css).digest("hex").slice(0, 8);

for (const l of LANGS.map((x) => x.code)) {
  homePage(l);
  for (const c of catsMeta) catPage(l, c);
  for (const a of apps) appPage(l, a);
}

// 404 (English, noindex, absolute-path assets so it works at any depth)
{
  const t = T.en;
  const html = shell({ l: "en", title: `${t.nf_title} – WebAppBay`, desc: t.nf_text, rel: () => "/", page: "404",
    body: `<section class="wrap nf"><h1>${esc(t.nf_title)}</h1><p class="lead">${esc(t.nf_text)}</p><a class="btn primary lg" href="/">${esc(t.nf_home)}</a></section>` })
    .replace("<head>", '<head>\n<meta name="robots" content="noindex">');
  files.set("404.html", html);
}

// sitemap with hreflang alternates
{
  const groups = [(l) => paths.home(l), ...catIds.map((c) => (l) => paths.cat(l, c)), ...apps.map((a) => (l) => paths.app(l, a.id))];
  const alt = (g) => LANGS.map((x) => `<xhtml:link rel="alternate" hreflang="${x.hreflang}" href="${SITE + g(x.code)}"/>`).join("") + `<xhtml:link rel="alternate" hreflang="x-default" href="${SITE + g("en")}"/>`;
  const urls = groups.flatMap((g) => LANGS.map((x) => `<url><loc>${SITE + g(x.code)}</loc>${alt(g)}</url>`));
  files.set("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join("\n")}\n</urlset>\n`);
  files.set("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
}
files.set("apps.css", css);
files.set("favicon.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4f46e5"/><stop offset="1" stop-color="#7c3aed"/></linearGradient></defs><rect width="32" height="32" rx="8" fill="url(#g)"/><path d="M14.5 7h3v9h3.2L16 21l-4.7-5h3.2z" fill="#fff"/><path d="M8.5 22h15v2.5h-15z" fill="#fff"/></svg>\n`);

// ---------- write ----------
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await cp(new URL("src/static/", ROOT), OUT, { recursive: true });
for (const [p, content] of files) {
  const dest = new URL(p.replace(/^\//, ""), OUT);
  await mkdir(new URL("./", dest), { recursive: true });
  await writeFile(dest, content);
}
// service worker: stamp the cache name with a content hash so updates roll out
{
  const sw = await readFile(new URL("sw.js", OUT), "utf8");
  const v = createHash("sha1").update(ASSET_V.css + ASSET_V.js + ASSET_V.th + ASSET_V.apps + sitemapLen()).digest("hex").slice(0, 8);
  await writeFile(new URL("sw.js", OUT), sw.replace("__BUILD__", v));
}
function sitemapLen() { return String(files.size); }

console.log(`built ${files.size} generated files for ${apps.length} apps × ${LANGS.length} languages -> dist/`);
