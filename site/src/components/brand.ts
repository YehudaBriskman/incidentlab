// The IncidentLab mark, "Outlier" (docs/BRAND.md, #316): four log lines on a 16-unit grid, 2-unit bars and
// 1-unit gaps, the third running long in the accent. Colours come from the CSS (`.brand-mark`): text-2 for the
// ordinary lines, the accent for the outlier, CanvasText in forced colours (the outlier is told by length).
// The geometry lives in brand/mark.ts; scripts/brand-assets.mts writes the static copies (favicon, public/brand/,
// the PNGs, index.html's loader) from the same data.
import { h, svgEl, type Child } from "../lib/dom";
import { BRAND_NAME, MARK_BAR, MARK_GRID, MARK_LINES, MARK_RADIUS, MARK_X } from "../brand/mark";

export { BRAND_NAME };

/** The mark at `size` px, decorative (the text beside it names it). `loader` adds the classes the loader animates. */
export function brandMark(size = 20, opts: { loader?: boolean } = {}): SVGSVGElement {
  return svgEl(
    "svg",
    {
      class: opts.loader === true ? "brand-mark brand-loader-mark" : "brand-mark",
      viewBox: `0 0 ${MARK_GRID} ${MARK_GRID}`,
      width: size,
      height: size,
      "aria-hidden": "true",
      focusable: "false",
    },
    MARK_LINES.map((l) => svgEl("rect", { class: l.cls, x: MARK_X, y: l.y, width: l.width, height: MARK_BAR, rx: MARK_RADIUS })),
  );
}

/** The lockup: the mark, then the wordmark (the order follows the reading direction; the mark is never mirrored). */
export function brandLockup(opts: { size?: number; descriptor?: string | null; cls?: string } = {}): HTMLElement {
  return h(
    "span",
    { class: opts.cls === undefined ? "brand" : `brand ${opts.cls}` },
    brandMark(opts.size ?? 20),
    h("span", { class: "brand-word", lang: "en", dir: "ltr" }, BRAND_NAME),
    opts.descriptor ? h("span", { class: "brand-desc" }, opts.descriptor) : null,
  );
}

/**
 * The branded loader (#319): the lines are read top to bottom, then the outlier runs long, on a 1.2s loop
 * (opacity and scaleX only; a fade with reduced motion). It is the status itself: one role=status with `label`.
 * Absolutely placed by its host, so it never moves the page.
 */
export function brandLoader(label: Child, opts: { cls?: string; size?: number } = {}): HTMLElement {
  return h(
    "p",
    { class: opts.cls === undefined ? "brand-loader" : `brand-loader ${opts.cls}`, role: "status" },
    brandMark(opts.size ?? 24, { loader: true }),
    h("span", { class: "brand-loader-label" }, label),
  );
}
