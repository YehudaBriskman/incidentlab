// The size of home's cards as this browser last saw them (#237). While their data loads, the cards take that room
// again, so a returning player's page doesn't move when the answers land. Layout numbers only: nothing personal.
import { z } from "zod";
import { readSnapshot, writeSnapshot } from "./snapshot";

export const HOME_CARDS = ["home-continue", "home-today", "home-classes", "home-streak"] as const;
const SNAPSHOT_KEY = "home-shape";
const MAX_AGE_MS = 7 * 24 * 60 * 60_000;
const ShapeSchema = z.object({
  /** the window width the heights were measured at: at another width they mean nothing */
  width: z.number(),
  /** the Today card had the top row to itself (no Continue card beside it) */
  single: z.boolean(),
  heights: z.record(z.string(), z.number().min(0).max(1000)),
});
export type HomeShape = z.infer<typeof ShapeSchema>;

export function readHomeShape(width: number): HomeShape | null {
  const shape = readSnapshot(SNAPSHOT_KEY, ShapeSchema, MAX_AGE_MS);
  return shape !== null && shape.width === width ? shape : null;
}

const cardsIn = (dash: ParentNode): [string, HTMLElement][] =>
  HOME_CARDS.flatMap((name): [string, HTMLElement][] => {
    // the Start-here card has a size of its own
    const el = dash.querySelector<HTMLElement>(`.${name}:not(.home-start)`);
    return el === null ? [] : [[name, el]];
  });

/** Gives each card on the page the room it had last time. */
export function holdHomeShape(dash: ParentNode, shape: HomeShape): void {
  for (const [name, el] of cardsIn(dash)) {
    const height = shape.heights[name];
    if (height === undefined) continue;
    el.style.minBlockSize = `${height}px`;
    el.style.maxBlockSize = `${height}px`; // a skeleton taller than last time is clipped to it
  }
}

/** Remembers the loaded page's card sizes. */
export function saveHomeShape(dash: ParentNode, width: number, single: boolean): void {
  const heights = Object.fromEntries(cardsIn(dash).map(([name, el]) => [name, Math.round(el.getBoundingClientRect().height)]));
  writeSnapshot(SNAPSHOT_KEY, { width, single, heights } satisfies HomeShape);
}
