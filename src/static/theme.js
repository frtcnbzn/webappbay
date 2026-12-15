// Runs before first paint (blocking, in <head>): theme + feature flags, so there is no flash.
(function () {
  var d = document.documentElement;
  try {
    var t = localStorage.getItem("wab-theme");
    if (t === "light" || t === "dark") d.setAttribute("data-theme", t);
  } catch (e) {}
  d.setAttribute("data-js", "");
  var ok = typeof Navigator !== "undefined" && typeof Navigator.prototype.install === "function";
  d.setAttribute("data-install", ok ? "yes" : "no");
})();
