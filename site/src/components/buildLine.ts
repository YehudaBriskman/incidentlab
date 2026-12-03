// "Version v1.2.3 (0123456789ab)" (#314): the running build, from `<meta name="build">` (lib/build-stamp.ts), for the
// landing footer and the About page. Nothing without a stamp (the dev server). The stamp is code: always LTR.
import { TS } from "../i18n/strings-shell";
import { h } from "../lib/dom";
import { runningBuild } from "../lib/build-stamp";

export function buildLine(className: string): HTMLElement | null {
  const stamp = runningBuild();
  return stamp === null ? null : h("p", { class: `build-line ${className}` }, TS().versionLabel, " ", h("span", { dir: "ltr", translate: "no" }, stamp));
}
