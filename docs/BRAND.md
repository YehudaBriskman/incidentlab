# IncidentLab brand: "Outlier"

Direction A of the brand round (#316), chosen by the owner. **Find the line.** / **מצאו את השורה.**

The brand sits on the Night Shift tokens in [DESIGN.md](../DESIGN.md). It changes no colour value and adds no
font: the mark spends the one accent on one line, and the wordmark is the system sans the product already uses.
DESIGN.md stays the record for tokens and components; this file covers the name, the mark and the voice.

## Positioning

IncidentLab is where engineers practise the quiet part of an outage: reading evidence until one line explains
everything. Every case ends the same way, thousands of ordinary log lines and one that does not fit. The mark is
that moment.

## Voice

- Terse and exact, like a good commit message. Short sentences, real numbers.
- Wit is dry and rare: one line per screen at most, and never on an error that cost points.
- Hebrew speaks in the neutral plural ("מצאו", "בדקו"), with technical nouns left in English inside an LTR island
  (DESIGN.md, Voice & Content Strategy).

| Moment | English | Hebrew |
|---|---|---|
| Tagline | Find the line. | מצאו את השורה. |
| Loading evidence | Reading the logs… | קוראים את הלוגים… |
| Solved | That's the line. Stage 3 is open. | זאת השורה. שלב 3 פתוח. |
| Wrong answer | Not that line. Check what happened before 03:12. | לא השורה הזאת. בדקו מה קרה לפני 03:12. |

The generic route loader keeps the plain "Loading…" / "טוען…": the log line belongs where logs are being read
(the Evidence Explorer).

## The mark

Four log lines; the third runs past the column, in the accent.

- **Grid:** a 16-unit square. Bars are 2 units high with a 1-unit gap, fully rounded (`rx` 1), starting at x 2.
  From the top: width 8, 5, **12** (the outlier), 7, at y 2, 5, 8, 11. Every edge falls on a whole unit, so the
  16px favicon is drawn pixel for pixel, not shrunk from a poster.
- **Meaning lives in length, not colour.** The outlier is the longest line, so the mark still reads in mono, in
  print and in forced-colours mode (where the app draws every line in `CanvasText`).
- **Never mirrored.** Logs, timelines and terminals run left to right in Hebrew too (DESIGN.md's LTR islands).
  Only the order of mark and wordmark in a lockup follows the reading direction.
- **Clear space:** the 2-unit margin inside the 16-unit box, at whatever size the mark is drawn (one bar height).
  Keep other content out of it; in a lockup the gap to the wordmark is the same (8px at a 20px mark, `--space-2`).
- **Sizes:** 16px is the minimum (favicon, a browser tab). In the app: 20 in the top bar crumb and the sign-in
  card, 22 in the nav, 24 in the footer and the loader, 40 in the Explorer loader, 1.4em on the projector board.

### Colours

| Version | Ordinary lines | Outlier | Use |
|---|---|---|---|
| Light (`brand/mark.svg`) | `--text-2` light, `#4d4640` | `--accent`, `#f5a524` | light grounds |
| Dark (`brand/mark-dark.svg`) | `--text-2` dark, `#dad5cf` | `--accent`, `#f5a524` | dark grounds, the code island |
| Mono black (`brand/mark-mono-black.svg`) | `#000` | `#000` | stamps, print, etching |
| Mono white (`brand/mark-mono-white.svg`) | `#fff` | `#fff` | on photos or solid dark fills |

In the app the mark is drawn by `brandMark()` (`site/src/components/brand.ts`) and takes its colours from the
tokens: `--text-2` for the lines and `--accent` for the outlier, or the host's `--bm-line` / `--bm-outlier` (the
Explorer uses `--code-muted` and `--code-accent`). The amber outlier is 1.8:1 on the light canvas: fine for a
2-unit filled bar in a logo, never as a hairline or as text (amber text is `--accent-text`).

## Wordmark

"IncidentLab", one word, capital I and L, in the system sans at weight 650 with −0.02em tracking (`.brand-word`).
Not in mono, not lower-case, not split into two colours.

- **Hebrew:** the wordmark stays Latin ("IncidentLab") so the name stays searchable and there is one logo. Where a
  descriptor is shown (the sign-in card, the landing footer) Hebrew adds **"מעבדת תקלות"** after a middle dot.
  English shows no descriptor: the name already says it. Never use a transliteration (אינסידנט לאב).
- **Lockup:** the mark, then the wordmark, in reading order: mark on the left in English, on the right in Hebrew.
  The mark is the height of the wordmark's cap height plus its descender, about 1.4× the font size.
- Source files: `site/public/brand/lockup.svg` (light) and `lockup-dark.svg`. Their wordmark is live text in the
  system font (fitted to a fixed width with `textLength`); outline it in the target font before print.
- README logo: `site/public/brand/readme-logo.svg` and `readme-logo-dark.svg`, the same lockup at 2× for the
  README's `<picture>` (GitHub's light and dark themes).

## Icons

| File | Size | What |
|---|---|---|
| `site/public/favicon.svg` | 16 | the mark, its lines switching with `prefers-color-scheme` |
| `site/public/apple-touch-icon.png` | 180 | full-bleed dark tile (iOS rounds it), mark at 9px per unit |
| `site/public/icon-192.png`, `icon-512.png` | 192, 512 | rounded dark tile, for the manifest (`purpose: any`) |
| `site/public/icon-maskable-512.png` | 512 | full bleed, mark inside the 40% safe circle (`purpose: maskable`) |
| `site/public/og-image.png` | 1200×630 | mark, wordmark, tagline and a log pane whose one long line is the outlier; no case text |
| `.github/social-preview.png` | 1280×640 | the same card for GitHub; upload it by hand in Settings > Social preview |
| `site/public/manifest.webmanifest` | | the web app manifest |

**One source.** The geometry and the static colours live in `site/src/brand/mark.ts` (`MARK_LINES`,
`BRAND_COLORS`, `BRAND_NAME`). The app draws from it (`brandMark()`), and `scripts/brand-assets.mts` writes every
static copy from it: the favicon, `site/public/brand/*.svg` and index.html's static loader, plus the PNGs, the OG
image and the GitHub social preview with `--png` (Playwright from `tests/e2e`, `CHROMIUM_PATH` to pick a browser). `build-all.sh` runs it with
`--check`, so a hand edit to a copy fails the build. After `--png`, look at the PNGs.

## Motion: the loader

`brandLoader(label)` (`site/src/components/brand.ts`, DESIGN.md "Brand loader"): the lines are read top to
bottom, then the outlier runs long. A 1.2s loop on opacity and one `scaleX`, nothing rotates, so it never reads
as a spinner. With reduced motion (the OS setting or `[data-motion=reduce]`) the whole mark only fades
(opacity 1 to 0.45). It is the route skeleton's status and the Explorer's file-loading status.

## Do

- Use the mark with the wordmark wherever the product names itself (nav, landing top bar, sign-in, footer,
  projector board).
- Keep the accent on the outlier only. The other lines are `--text-2`.
- Let the mark sit on `--level-0`, `--level-1` or the code ground. On a photo or a busy ground use a mono version.

## Don't

- Don't mirror, rotate, skew or outline the mark, or reorder or recolour its lines.
- Don't put the accent on more than one line, or use the amber line as a UI hairline or divider.
- Don't set the wordmark in mono or lower case ("incidentlab"), or colour half of it.
- Don't use the old warning triangle (▲): warning is a status role in this system, and a logo should not say
  "something is wrong".
- Don't transliterate the name into Hebrew letters.
- Don't build a spinner from the mark.
