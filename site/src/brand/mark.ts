// The one source of the IncidentLab mark's geometry and brand colours (docs/BRAND.md, #316, #334).
// The app draws it from here (components/brand.ts), and scripts/brand-assets.mts writes every static copy from
// here: public/favicon.svg, public/brand/*.svg, the PNG icons, the OG image and index.html's static loader.
// Plain data, no DOM, so Node can import it with --experimental-strip-types.

/** The wordmark. It stays Latin in Hebrew too; the descriptor carries the language. */
export const BRAND_NAME = "IncidentLab";

/** One log line on the 16-unit grid: 2 units high, fully rounded, starting at x 2. */
export interface MarkLine {
  readonly y: number;
  readonly width: number;
  /** The long line, in the accent. */
  readonly outlier: boolean;
  /** CSS class in the app: bm-outlier, or bm-line bm-line-<n> (n = 1-based row, for the loader's stagger). */
  readonly cls: string;
}

export const MARK_GRID = 16;
export const MARK_X = 2;
export const MARK_BAR = 2;
export const MARK_RADIUS = 1;

/** From the top: 8, 5, 12 (the outlier), 7 wide, at y 2, 5, 8, 11. Whole units only, so 16px is pixel-true. */
export const MARK_LINES: readonly MarkLine[] = [
  { y: 2, width: 8, outlier: false, cls: "bm-line bm-line-1" },
  { y: 5, width: 5, outlier: false, cls: "bm-line bm-line-2" },
  { y: 8, width: 12, outlier: true, cls: "bm-outlier" },
  { y: 11, width: 7, outlier: false, cls: "bm-line bm-line-4" },
];

/** The static colours (the tokens' sRGB values; the app itself uses the CSS tokens). */
export const BRAND_COLORS = {
  accent: "#f5a524", // --accent
  lineLight: "#4d4640", // --text-2, light
  lineDark: "#dad5cf", // --text-2, dark
  inkLight: "#1c1713", // --text-1, light
  inkDark: "#f2f0ec", // --text-1, dark
  night: "#100e0c", // --level-0, dark
  nightGlow: "#2a2621",
} as const;
