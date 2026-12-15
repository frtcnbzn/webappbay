// WebAppBay client: search/filter/sort, favorites, install, theme, language. No dependencies.
(function () {
  "use strict";
  var cfgEl = document.getElementById("cfg");
  if (!cfgEl) return;
  var cfg = JSON.parse(cfgEl.textContent);
  var t = cfg.t;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  };
  var fold = function (s) { return String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i").toLowerCase(); };
  var fmt = function (s, v) { return s.replace(/\{(\w+)\}/g, function (_, k) { return k in v ? v[k] : "{" + k + "}"; }); };

  /* ---------- toast ---------- */
  var toastEl = $("#toast"), toastTimer;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 4500);
  }

  /* ---------- install (Web Install API) ---------- */
  // navigator.install() must be the first await in the click handler (transient activation).
  document.addEventListener("click", function (e) {
    var btn = e.target.closest && e.target.closest(".js-install");
    if (!btn || typeof navigator.install !== "function") return;
    e.preventDefault();
    if (btn.getAttribute("aria-disabled") === "true") return;
    var opts = { manifest: btn.dataset.manifest };
    if (btn.dataset.manifestId) opts.manifestId = btn.dataset.manifestId;
    btn.setAttribute("aria-disabled", "true");
    var p;
    try { p = navigator.install(opts); } catch (err) { p = Promise.reject(err); }
    p.then(function () { toast(t.msg_ok); })
      .catch(function (err) {
        var n = err && err.name;
        toast(n === "AbortError" ? t.msg_abort : n === "DataError" ? t.msg_invalid : n === "NotAllowedError" ? t.msg_retry : t.msg_fail);
      })
      .then(function () { btn.removeAttribute("aria-disabled"); });
  });

  // Installing WebAppBay itself (classic prompt; only where the browser offers it).
  var deferred, selfBtn = $(".js-self");
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferred = e;
    if (selfBtn) selfBtn.hidden = false;
  });
  if (selfBtn) selfBtn.addEventListener("click", function () {
    if (!deferred) return;
    deferred.prompt();
    deferred.userChoice.then(function () { deferred = null; selfBtn.hidden = true; });
  });

  /* ---------- favorites ---------- */
  var favs = [];
  try { favs = JSON.parse(store.get("wab-fav") || "[]"); if (!Array.isArray(favs)) favs = []; } catch (e) { favs = []; }
  function paintFavs() {
    $$("[data-fav]").forEach(function (b) {
      var on = favs.indexOf(b.dataset.fav) >= 0;
      b.setAttribute("aria-pressed", on ? "true" : "false");
      var label = on ? t.fav_remove : t.fav_add;
      b.setAttribute("aria-label", label);
      b.title = label;
    });
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-fav]");
    if (!b) return;
    var id = b.dataset.fav, i = favs.indexOf(id);
    if (i >= 0) favs.splice(i, 1); else favs.push(id);
    store.set("wab-fav", JSON.stringify(favs));
    paintFavs();
    if (state.fav) apply();
  });

  /* ---------- filter / sort ---------- */
  var grid = $("#grid"), qInput = $("#q"), sortSel = $("#sort"), favChip = $("#fav-chip"), emptyEl = $("#empty"), countEl = $("#count");
  var home = cfg.page === "home";
  var cards = grid ? $$(".card", grid) : [];
  var cats = $$(".chip[data-cat]").map(function (c) { return c.dataset.cat; });
  var state = { q: "", cat: "all", fav: false, sort: "featured" };

  function readUrl() {
    var p = new URLSearchParams(location.search);
    state.q = p.get("q") || "";
    var c = p.get("c");
    state.cat = home && c && cats.indexOf(c) >= 0 ? c : "all";
    if (qInput) qInput.value = state.q;
  }
  function writeUrl(push) {
    if (!home) return;
    var p = new URLSearchParams();
    if (state.q) p.set("q", state.q);
    if (state.cat !== "all") p.set("c", state.cat);
    var s = p.toString();
    var url = location.pathname + (s ? "?" + s : "");
    if (url !== location.pathname + location.search) history[push ? "pushState" : "replaceState"](null, "", url);
  }
  function apply() {
    if (!cards.length || !favChip) return;
    var q = fold(state.q).trim().split(/\s+/).filter(Boolean);
    var shown = 0;
    cards.forEach(function (c) {
      var ok = (state.cat === "all" || c.dataset.cat === state.cat) &&
        (!state.fav || favs.indexOf(c.dataset.id) >= 0) &&
        q.every(function (w) { return c.dataset.q.indexOf(w) >= 0; });
      c.hidden = !ok;
      if (ok) shown++;
    });
    var sorted = cards.slice().sort(function (a, b) {
      if (state.sort === "az") return a.dataset.name.localeCompare(b.dataset.name);
      if (state.sort === "za") return b.dataset.name.localeCompare(a.dataset.name);
      return a.dataset.rank - b.dataset.rank;
    });
    sorted.forEach(function (c) { grid.appendChild(c); });
    if (countEl) countEl.textContent = fmt(t.apps_count, { n: shown });
    if (emptyEl) {
      emptyEl.hidden = shown !== 0;
      emptyEl.textContent = state.fav && !favs.length ? t.no_favorites : t.no_results;
    }
    $$(".chip[data-cat]").forEach(function (c) {
      var on = !state.fav && c.dataset.cat === state.cat;
      c.classList.toggle("is-active", on);
      if (on) c.setAttribute("aria-current", "page"); else c.removeAttribute("aria-current");
    });
    favChip.setAttribute("aria-pressed", state.fav ? "true" : "false");
  }
  if (favChip && cards.length) {
    readUrl();
    var form = qInput && qInput.form;
    if (form) form.addEventListener("submit", function (e) { e.preventDefault(); });
    if (qInput) qInput.addEventListener("input", function () { state.q = qInput.value; writeUrl(false); apply(); });
    if (sortSel) sortSel.addEventListener("change", function () { state.sort = sortSel.value; apply(); });
    favChip.addEventListener("click", function () { state.fav = !state.fav; apply(); });
    if (home) {
      // On the home page category chips filter in place; they are still real links for crawlers.
      document.addEventListener("click", function (e) {
        var c = e.target.closest && e.target.closest("a.chip[data-cat]");
        if (!c || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
        e.preventDefault();
        state.cat = c.dataset.cat;
        state.fav = false;
        writeUrl(true);
        apply();
      });
      window.addEventListener("popstate", function () { readUrl(); apply(); });
    }
    paintFavs();
    apply();
    document.addEventListener("keydown", function (e) {
      if (e.key !== "/" || !qInput || e.metaKey || e.ctrlKey || e.altKey) return;
      var a = document.activeElement;
      if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable)) return;
      e.preventDefault();
      qInput.focus();
    });
  } else {
    paintFavs();
  }

  /* ---------- theme ---------- */
  var themeBtn = $("#theme-btn");
  if (themeBtn) themeBtn.addEventListener("click", function () {
    var root = document.documentElement;
    var cur = root.getAttribute("data-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    var next = cur === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    store.set("wab-theme", next);
  });

  /* ---------- language ---------- */
  var langDetails = $("details.lang");
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[data-lang]");
    if (a) store.set("wab-lang", a.dataset.lang);
    if (langDetails && langDetails.open && !langDetails.contains(e.target)) langDetails.open = false;
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && langDetails && langDetails.open) { langDetails.open = false; langDetails.querySelector("summary").focus(); }
  });
  // Auto language: the first visit to an English page goes to the visitor's browser language if the
  // site has it; unsupported or undetectable languages stay on English. An explicit choice in the
  // language menu (stored, English included) always wins. Pages in other languages are never redirected,
  // so shared links and crawlers (which report en) see exactly the URL they asked for.
  function detect() {
    var prefs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
    var supported = Object.keys(cfg.suggest);
    for (var i = 0; i < prefs.length; i++) {
      var base = String(prefs[i] || "").toLowerCase().split("-")[0];
      if (supported.indexOf(base) >= 0) return base;
    }
    return "en";
  }
  function pageFor(code) { var a = $('a[data-lang="' + code + '"]'); return a ? a.getAttribute("href") : null; }
  var pref = store.get("wab-lang");
  var target = pref || detect();
  var guard = false;
  try { guard = sessionStorage.getItem("wab-redirected") === "1"; } catch (e) {}
  if (cfg.lang === "en" && target !== "en" && pageFor(target) && !guard) {
    try { sessionStorage.setItem("wab-redirected", "1"); } catch (e) {}
    location.replace(pageFor(target) + location.search + location.hash);
    return;
  }
  // Landed on a non-English page that does not match the browser language: offer, do not force.
  if (!pref && cfg.lang !== "en" && !store.get("wab-lang-dismissed")) {
    var want = detect(), banner = $("#lang-banner");
    if (want !== cfg.lang && pageFor(want) && banner) {
      var sg = cfg.suggest[want];
      $("#lang-banner-text").textContent = sg.t;
      var go = $("#lang-banner-go"); go.textContent = sg.b; go.href = pageFor(want); go.hreflang = want; go.dataset.lang = want;
      var x = $("#lang-banner-x"); x.textContent = sg.x;
      x.addEventListener("click", function () { store.set("wab-lang-dismissed", "1"); banner.hidden = true; });
      banner.hidden = false;
    }
  }

  /* ---------- share ---------- */
  var share = $("#share-btn");
  if (share) share.addEventListener("click", function () {
    var data = { title: share.dataset.title, url: share.dataset.url };
    if (navigator.share) { navigator.share(data).catch(function () {}); return; }
    if (navigator.clipboard) navigator.clipboard.writeText(data.url).then(function () { toast(t.copied); }, function () {});
  });

  /* ---------- service worker ---------- */
  if ("serviceWorker" in navigator && location.protocol === "https:" || location.hostname === "localhost") {
    navigator.serviceWorker.register("/sw.js").catch(function () {});
  }
})();
