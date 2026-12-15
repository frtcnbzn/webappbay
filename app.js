// Catalog UI + Web Install API wiring.
// Support check from Chrome's guide: typeof Navigator.prototype.install === "function".
const supportsInstall =
  typeof Navigator !== "undefined" && typeof Navigator.prototype.install === "function";

const $ = (s) => document.querySelector(s);
const grid = $("#grid");
const state = { apps: [], q: "", cat: "All" };

// ---------- helpers ----------
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};
const hue = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

// ---------- install ----------
async function installApp(app, button, status) {
  if (button.getAttribute("aria-disabled") === "true") return;
  button.setAttribute("aria-disabled", "true"); // aria-disabled keeps keyboard focus
  const opts = { manifest: app.manifest };
  if (app.manifestId) opts.manifestId = app.manifestId;
  try {
    // Must be the first await in the click handler to keep user activation.
    await navigator.install(opts);
    status.textContent = "Installed, or opened if you already had it.";
  } catch (err) {
    status.textContent =
      err.name === "AbortError" ? "Installation was canceled or could not complete."
      : err.name === "NotAllowedError" ? "Click the button again to install."
      : err.name === "DataError" ? "This app's install data is invalid right now."
      : "Installation could not start.";
    if (err.name !== "AbortError") console.error(err);
  } finally {
    button.removeAttribute("aria-disabled");
  }
}

// ---------- rendering ----------
function card(app) {
  const status = el("p", { className: "status", role: "status" });
  const avatar = el("div", { className: "avatar", ariaHidden: "true" }, app.name[0]);
  avatar.style.setProperty("--h", hue(app.name));

  const actions = el("div", { className: "actions" });
  if (supportsInstall) {
    const btn = el("button", { className: "btn", type: "button" }, "Install");
    btn.setAttribute("aria-label", `Install ${app.name}`);
    btn.addEventListener("click", () => installApp(app, btn, status));
    actions.append(btn);
  }
  actions.append(
    el("a", { className: "btn ghost", href: app.url, target: "_blank", rel: "noopener" },
      supportsInstall ? "Open" : "Open app"),
  );

  return el("li", { className: "card" },
    el("div", { className: "head" }, avatar,
      el("div", {}, el("h3", {}, app.name), el("span", { className: "tag" }, app.category))),
    el("p", { className: "desc" }, app.description),
    actions, status);
}

function render() {
  const q = state.q.trim().toLowerCase();
  const list = state.apps.filter(
    (a) => (state.cat === "All" || a.category === state.cat) &&
      (!q || `${a.name} ${a.description} ${a.category}`.toLowerCase().includes(q)),
  );
  grid.replaceChildren(...list.map(card));
  $("#count").textContent = list.length ? `${list.length} app${list.length === 1 ? "" : "s"}` : "No apps match your search.";
}

function renderCats() {
  const cats = ["All", ...new Set(state.apps.map((a) => a.category))].sort((a, b) => (a === "All" ? -1 : b === "All" ? 1 : a.localeCompare(b)));
  $("#cats").replaceChildren(...cats.map((c) => {
    const b = el("button", { type: "button", className: "chip" }, c);
    b.setAttribute("aria-pressed", String(c === state.cat));
    b.addEventListener("click", () => { state.cat = c; renderCats(); render(); });
    return b;
  }));
}

// ---------- self install (the store is a PWA too) ----------
function setupSelfInstall() {
  const btn = $("#install-self");
  let deferred;
  if (supportsInstall) {
    btn.hidden = false;
    btn.addEventListener("click", async () => {
      try { await navigator.install(); } catch (e) { if (e.name !== "AbortError") console.error(e); }
    });
    return;
  }
  // Fallback for browsers with beforeinstallprompt only.
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; btn.hidden = false; });
  btn.addEventListener("click", async () => {
    const p = deferred; deferred = undefined; btn.hidden = true;
    if (p) { await p.prompt(); await p.userChoice; }
  });
}

// ---------- boot ----------
if (!supportsInstall) {
  const note = $("#support-note");
  note.hidden = false;
  note.textContent = "Your browser doesn't support one-click installs yet (needs Chrome or Edge 158+). You can still open every app below.";
}
setupSelfInstall();
$("#q").addEventListener("input", (e) => { state.q = e.target.value; render(); });

try {
  const res = await fetch("/data/apps.json");
  if (!res.ok) throw new Error(res.status);
  state.apps = (await res.json()).sort((a, b) => a.name.localeCompare(b.name));
  renderCats();
  render();
} catch (e) {
  $("#count").textContent = "Could not load the catalog. Please reload.";
  console.error(e);
}

if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
