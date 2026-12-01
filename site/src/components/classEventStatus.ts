// A class event's status line ("● Spring finals · ends in 12:03 [Board frozen]"), shared by home's class rows
// (#183) and the case status line (#216), plus the page's one shared 1 s tick and the case page's class lookup.
import type { ClassDetail } from "../../shared/contract";
import { cachedMyClasses } from "../lib/class-api";
import { assignedCases, classEventPhase, glancedClasses, isClassBoardFrozen, pickClassEvent, type CaseClassEvent, type GlancedClass } from "../lib/challenges";
import { loadAccount } from "../lib/session";
import { h } from "../lib/dom";
import { serverNow } from "../lib/event";
import { TC } from "../i18n/strings-challenges";
import { TG } from "../i18n/strings-game";
import { formatCountdown } from "../lib/time";
import { getLang } from "../i18n/i18n";

/* ================= one shared 1 s tick ================= */

const ticks = new Set<() => void>();
let tickTimer = 0;

/**
 * Runs `draw` now and then every second while `el` is in the document (one interval for the whole page, shared
 * with the Today card's event line). `onStop` runs once `el` has left the page.
 */
export function everySecond(el: HTMLElement, draw: () => void, onStop?: () => void): void {
  const fn = (): void => {
    if (!el.isConnected) {
      ticks.delete(fn);
      onStop?.();
      return;
    }
    draw();
  };
  ticks.add(fn);
  draw();
  if (tickTimer !== 0) return;
  tickTimer = window.setInterval(() => {
    for (const f of [...ticks]) f();
    if (ticks.size === 0) {
      window.clearInterval(tickTimer);
      tickTimer = 0;
    }
  }, 1000);
}

/* ================= the status ================= */

/** "● Spring finals · ends in 12:03 [Board frozen]", redrawn every second from the class's own event window. */
export function eventStatus(event: ClassDetail["event"]): HTMLElement {
  const dot = h("span", { class: "dot", "aria-hidden": "true" });
  const name = h("bdi", { class: "home-class-event-name" });
  const when = h("span", { class: "home-class-when" });
  const frozen = h("span", { class: "chip pill-info home-class-frozen" }, TC().frozen);
  const el = h("span", { class: "home-class-event" }, dot, name, when, frozen);
  everySecond(el, () => {
    const now = serverNow();
    const phase = classEventPhase(event, now);
    const named = (event?.name ?? "").length > 0 ? (event?.name ?? "") : null;
    el.className = `home-class-event is-${phase.kind}`;
    dot.hidden = phase.kind !== "live";
    frozen.hidden = !(phase.kind === "live" || phase.kind === "over") || !isClassBoardFrozen(event, now);
    if (phase.kind === "none") {
      name.textContent = named ?? TC().noEvent;
      when.textContent = "";
    } else if (phase.kind === "before") {
      name.textContent = named ?? TC().eventUpcoming;
      when.textContent = TG().eventStartsIn(formatCountdown(phase.msLeft, getLang()));
    } else if (phase.kind === "live") {
      name.textContent = named ?? TC().eventLive;
      when.textContent = phase.msLeft === null ? TG().eventLive : TG().eventEndsIn(formatCountdown(phase.msLeft, getLang()));
    } else {
      name.textContent = named ?? TC().eventEnded;
      when.textContent = named === null ? "" : TG().eventOver;
    }
    // a frozen board says so instead of the countdown (the class page keeps the clock): the row stays one line
    when.hidden = when.textContent === "" || !frozen.hidden;
  });
  return el;
}

/* ================= the case page's class event (#216) ================= */

type ClassEventPick = CaseClassEvent<NonNullable<ClassDetail["event"]>> | null;

/** The case page's look at my classes (#231): one shared GET /api/classes, at most ten minutes old. */
const CACHE_MS = 10 * 60_000;

/** My active classes with their glance, or [] (signed out, a guest, or the lookup failed). */
export async function myGlancedClasses(maxAgeMs = CACHE_MS): Promise<GlancedClass[]> {
  try {
    const account = await loadAccount();
    if (account === null || account.kind === "guest" || account.role === "admin") return [];
    return glancedClasses(await cachedMyClasses(account.id, maxAgeMs));
  } catch {
    return [];
  }
}

/** What a case page shows of my classes: the class event on it, and the classes that assigned it. */
export type CaseClassContext = { readonly event: ClassEventPick; readonly assignedBy: readonly string[] };

export function caseClassContext(caseId: string): Promise<CaseClassContext> {
  return myGlancedClasses().then((classes) => ({
    event: pickClassEvent(classes.map((c) => ({ id: c.id, name: c.name, event: c.glance.event, caseIds: c.glance.caseIds })), caseId, serverNow()),
    assignedBy: assignedCases(classes).get(caseId) ?? [],
  }));
}
