// Applies the saved display settings before first paint (no flash of the wrong theme or text size), and
// reserves the page-panel column on routes that have one (no layout shift when the panel mounts), the route's
// skeleton and the announcement's place (#237).
// A classic script loaded synchronously from <head>: the CSP (script-src 'self') blocks inline scripts.
// Same key, shape and attribute mapping as site/src/shell/settings.ts; keep the two in step.
(function () {
  "use strict";
  var root = document.documentElement;
  // Has this browser dismissed this version of the site announcement? The same keys and version hash (FNV-1a) as
  // versionOf() and isDismissed() in src/shell/frame.ts; keep them in step (tests/e2e/loading.spec.ts checks it).
  function dismissed(note, en, he) {
    var parts = JSON.stringify(["site", en, he, note.level, note.audience || "everyone", note.classId || null, note.caseId || null]);
    var hash = 0x811c9dc5;
    for (var ch of parts) {
      hash ^= ch.codePointAt(0) || 0;
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    var list = JSON.parse(window.localStorage.getItem("il.announce.dismissed.v2") || "[]");
    if (Array.isArray(list) && list.indexOf(hash.toString(36)) !== -1) return true;
    // before #228 the key held the dismissed text itself
    var plain = he === "" && (note.audience || "everyone") === "everyone" && !note.caseId;
    return plain && window.localStorage.getItem("il.announce.dismissed") === en;
  }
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
  // The announcement's place (#237): the remembered event (src/lib/event.ts, 10 minutes at most) has one that
  // src/shell/frame.ts will show to anyone on this route (everyone's, not scoped to another case, not dismissed), so
  // index.html's static copy shows its text until the app's own banner replaces it, folded to one line on case routes
  // as the app folds it (#228). One for guests, signed-in players or a class waits for the session: nothing is held.
  // The text goes in as a CSS string, quotes and backslashes escaped: it is never markup.
  try {
    var snap = JSON.parse(window.localStorage.getItem("il.snap.event") || "null");
    var event = snap && snap.value && snap.value.event;
    var note = event && event.announcement;
    var age = snap && typeof snap.at === "number" ? Date.now() - snap.at : Infinity;
    var caseRoute = /^case\/([^/]+)/.exec(path);
    var routeCase = caseRoute === null ? null : decodeURIComponent(caseRoute[1]);
    if (note && age <= 600000 && age >= -60000 && (note.audience || "everyone") === "everyone" && (!note.caseId || note.caseId === routeCase)) {
      var en = typeof note.text === "string" ? note.text : "";
      var he = typeof note.textHe === "string" ? note.textHe : "";
      var shown = lang === "he" ? he || en : en || he;
      if (shown !== "" && !dismissed(note, en, he)) {
        root.style.setProperty("--boot-notice", '"' + shown.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r\n|[\r\n\f]/g, "\\A ") + '"');
        root.setAttribute("data-boot-notice", note.level === "warning" ? "warning" : "info");
        if (routeCase !== null) root.setAttribute("data-boot-compact", "");
      }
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
  if (s.theme === "light" || s.theme === "dark") {
    root.setAttribute("data-theme", s.theme);
    // the browser chrome follows the chosen theme (#332): the same switch as applyThemeColor() in src/shell/settings.ts
    var metas = document.querySelectorAll('meta[name="theme-color"][media]');
    for (var i = 0; i < metas.length; i++) {
      var own = metas[i].getAttribute("data-media") || metas[i].media;
      metas[i].setAttribute("data-media", own);
      metas[i].media = s.theme === (own.indexOf("dark") !== -1 ? "dark" : "light") ? "all" : "not all";
    }
  }
  if (s.textScale === 112.5 || s.textScale === 125) root.setAttribute("data-text-scale", String(s.textScale));
  if (s.reducedMotion === "reduce") root.setAttribute("data-motion", "reduce");
  if (s.highContrast === true) root.setAttribute("data-contrast", "more");
  if (s.spacing === "wide") root.setAttribute("data-spacing", "wide");
  if (s.navCollapsed === true) root.setAttribute("data-nav", "collapsed");
})();
