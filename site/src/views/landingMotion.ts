// The landing's reveal fallback (#331). Where CSS scroll-driven animations run (animation-timeline: view()), the
// landing's motion is pure CSS (landing.css) and this does nothing. Elsewhere it marks what starts below the fold
// as waiting and shows it once, the first time it scrolls into view (an IntersectionObserver, never a scroll
// listener). Nothing is hidden with reduced motion (the OS setting or [data-motion=reduce]), without
// IntersectionObserver, or if this never runs: the page's resting state is its finished state.

const REVEAL = ".lp-rv, .lp-scene";

const motionAllowed = (): boolean =>
  document.documentElement.getAttribute("data-motion") !== "reduce" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const scrollTimelines = (): boolean => typeof CSS !== "undefined" && CSS.supports("animation-timeline: view()");

/** Starts the fallback reveal on the landing's root; returns a function that stops it. */
export function revealOnce(root: HTMLElement): () => void {
  if (scrollTimelines() || !motionAllowed() || !("IntersectionObserver" in window)) return () => undefined;
  const scroller = root.closest<HTMLElement>(".app-content");
  const fold = scroller?.getBoundingClientRect().bottom ?? window.innerHeight;
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.remove("is-waiting");
        e.target.classList.add("is-shown");
        io.unobserve(e.target);
      }
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
  );
  for (const el of root.querySelectorAll<HTMLElement>(REVEAL)) {
    if (el.getBoundingClientRect().top < fold) continue; // on screen at load: never hidden
    el.classList.add("is-waiting");
    io.observe(el);
  }
  root.classList.add("lp-io");
  return () => io.disconnect();
}
