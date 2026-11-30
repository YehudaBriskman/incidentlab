// Applies the saved display settings before first paint (no flash of the wrong theme or text size), and
// reserves the page-panel column on routes that have one (no layout shift when the panel mounts), the route's
// skeleton and the announcement's place (#237).
// A classic script loaded synchronously from <head>: the CSP (script-src 'self') blocks inline scripts.
// Same key, shape and attribute mapping as site/src/shell/settings.ts; keep the two in step.
(function () {
  "use strict";
  var root = document.documentElement;
  // Same route test as asideRoute() in site/src/main.ts: the settings
  // sections (#219, lib/settings-route.ts) have a page panel. The case workspace (#281) has none.
  var path = window.location.hash.replace(/^#\/?/, "").split("?")[0] || "";
  if (/^settings\/(account|security|privacy|display)\/?$/.test(path)) {
    root.setAttribute("data-aside-page", "");
  }
  // The static first paint in index.html (#225, #279): its language before the app boots (same rule as getLang() in
  // src/i18n/i18n.ts), and the landing's hero only on the landing (#/), for everyone. A likely signed-in visitor
  // (the same hint as likelySignedIn() in src/lib/session.ts) gets the dashboard call to action (html[data-signed]).
  // Every other route shows the plain loading card instead.
  var lang = null;
  var signedIn = false;
  try {
    lang = window.localStorage.getItem("il.lang");
    signedIn = window.localStorage.getItem("il.signedIn") === "1";
  } catch (e) {
    /* storage blocked: browser language, signed out */
  }
  if (lang !== "he" && lang !== "en") lang = (navigator.language || "").toLowerCase().indexOf("he") === 0 ? "he" : "en";
  root.lang = lang;
  root.dir = lang === "he" ? "rtl" : "ltr";
  // The Hebrew strings are a chunk of their own (#244, named by vite.config.ts): fetch it beside the app's code.
  var heChunk = document.querySelector('meta[name="il-he"]');
  if (lang === "he" && heChunk !== null && document.head !== null) {
    var preload = document.createElement("link");
    preload.rel = "modulepreload";
    preload.href = heChunk.getAttribute("content") || "";
    if (preload.href !== "") document.head.appendChild(preload);
  }
  if (path !== "") root.setAttribute("data-boot", "app");
  // which skeleton the first paint shows (#237): the case workspace, or a generic page (src/shell/skeleton.ts)
  if (path !== "") root.setAttribute("data-boot-route", /^case\/[^/]+\/?$/.test(path) ? "case" : "page");
  if (signedIn) root.setAttribute("data-signed", "");
  // The announcement's place (#237): the remembered event (src/lib/event.ts, 10 minutes at most) has one this
  // browser hasn't dismissed (src/shell/frame.ts), so index.html's static copy shows its text until the app's own
  // banner replaces it. The text goes in as a CSS string, quotes and backslashes escaped: it is never markup.
  try {
    var snap = JSON.parse(window.localStorage.getItem("il.snap.event") || "null");
    var event = snap && snap.value && snap.value.event;
    var note = event && event.announcement;
    var age = snap && typeof snap.at === "number" ? Date.now() - snap.at : Infinity;
    if (note && typeof note.text === "string" && note.text !== "" && age <= 600000 && age >= -60000 && note.text !== window.localStorage.getItem("il.announce.dismissed")) {
      root.style.setProperty("--boot-notice", '"' + note.text.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r\n|[\r\n\f]/g, "\\A ") + '"');
      root.setAttribute("data-boot-notice", note.level === "warning" ? "warning" : "info");
    }
  } catch (e) {
    /* storage blocked or a bad snapshot: no reserved place */
  }
  // the landing has no app rail for visitors (#295); index.html starts with the flag, so a no-JS paint matches
  if (path !== "") root.removeAttribute("data-landing");
  var raw = null;
  try {
    raw = window.localStorage.getItem("il.settings");
  } catch (e) {
    return; // storage blocked: defaults
  }
  if (raw === null) return;
  var s;
  try {
    s = JSON.parse(raw);
  } catch (e) {
    return;
  }
  if (typeof s !== "object" || s === null) return;
  if (s.theme === "light" || s.theme === "dark") root.setAttribute("data-theme", s.theme);
  if (s.textScale === 112.5 || s.textScale === 125) root.setAttribute("data-text-scale", String(s.textScale));
  if (s.reducedMotion === "reduce") root.setAttribute("data-motion", "reduce");
  if (s.highContrast === true) root.setAttribute("data-contrast", "more");
  if (s.spacing === "wide") root.setAttribute("data-spacing", "wide");
  if (s.navCollapsed === true) root.setAttribute("data-nav", "collapsed");
})();
