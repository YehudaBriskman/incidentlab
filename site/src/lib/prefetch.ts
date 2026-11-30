// Prefetch a case on intent (#244): a pointer resting on a case link, keyboard focus on one, or idle time on home for
// today's case. It loads the case page's code and the case's public content (CDN-cached, so no function call on a
// hit) into the same caches the router uses, so the click opens the case without waiting for either. Never the
// player's progress, hints or commands: those are personal or paid and are only fetched by the case page itself.
import { isPublicCase, loadCase } from "../content/load";

/** A pointer must rest this long on a link before it counts as intent (a sweep across a list fetches nothing). */
const HOVER_MS = 80;

/** The case id a link opens (`#/case/<id>` or `#/case/<id>?tab=…`), or null for any other link. */
export function caseLinkId(href: string): string | null {
  const m = /^#\/case\/([^/?#]+)(?:\?[^#]*)?$/.exec(href);
  if (m === null || m[1] === undefined) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}

/** The visitor asked to save data, or is on a 2G-class link: prefetch nothing. */
function saveData(): boolean {
  const connection: unknown = Reflect.get(navigator, "connection");
  if (typeof connection !== "object" || connection === null) return false;
  const effective: unknown = Reflect.get(connection, "effectiveType");
  return Reflect.get(connection, "saveData") === true || effective === "slow-2g" || effective === "2g";
}

let loadViews: (() => Promise<unknown>) | null = null;
const started = new Set<string>();

/** Starts loading a case's page code and content, once per case and page load; quietly does nothing on failure. */
export function prefetchCase(id: string): void {
  if (started.has(id) || !isPublicCase(id) || saveData()) return; // private case content is no-store: never ahead of a click
  started.add(id);
  void loadViews?.().catch(() => undefined);
  // loadCase keeps a failed fetch out of its cache, so the click simply fetches again
  void loadCase(id).catch(() => started.delete(id));
}

/** In idle time (or after a short wait where the browser has no idle callback): today's case on home. */
export function prefetchWhenIdle(id: string): void {
  const run = (): void => prefetchCase(id);
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(run, { timeout: 4000 });
  else window.setTimeout(run, 1500);
}

/** Wires the document: hover (after a short rest) and focus on any case link prefetch that case. Call once. */
export function initCasePrefetch(views: () => Promise<unknown>): void {
  loadViews = views;
  let timer: number | null = null;
  let pending: HTMLAnchorElement | null = null;
  const linkOf = (target: EventTarget | null): HTMLAnchorElement | null => (target instanceof Element ? target.closest<HTMLAnchorElement>('a[href^="#/case/"]') : null);
  const idOf = (link: HTMLAnchorElement): string | null => caseLinkId(link.getAttribute("href") ?? "");
  document.addEventListener("pointerover", (ev) => {
    const link = linkOf(ev.target);
    if (link === pending) return;
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
    pending = link;
    if (link === null || ev.pointerType === "touch") return; // a touch is the tap itself: no time to win
    timer = window.setTimeout(() => {
      timer = null;
      const id = idOf(link);
      if (id !== null && link.isConnected) prefetchCase(id);
    }, HOVER_MS);
  });
  document.addEventListener("focusin", (ev) => {
    const link = linkOf(ev.target);
    const id = link === null ? null : idOf(link);
    if (id !== null) prefetchCase(id);
  });
}
