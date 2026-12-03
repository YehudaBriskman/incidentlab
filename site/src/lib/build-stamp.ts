// The build stamp (#313, #314): what `<meta name="build">` carries and the footer, the About page and the admin
// overview show. A build from a release tag reads `v1.2.3 (0123456789ab)`; any other build reads the commit alone
// (`0123456789ab`, `-dirty` when the tree had uncommitted changes). vite.config.ts writes it; scripts/deploy.sh
// passes the tag in as BUILD_TAG, and the smoke test checks the live page against the tag just deployed.

/** A release tag: `v` and a semantic version (scripts/release.sh makes them). */
export const RELEASE_TAG = /^v\d+\.\d+\.\d+$/;

/** The stamp for a build of `sha`, from release tag `tag` when there is one. Pure. */
export function formatBuildStamp(tag: string | null, sha: string): string {
  const t = tag?.trim() ?? "";
  return RELEASE_TAG.test(t) ? `${t} (${sha})` : sha;
}

/** The release tag a stamp names, or null for a build that was not made from one. Pure. */
export function stampVersion(stamp: string): string | null {
  const first = stamp.trim().split(/\s+/)[0] ?? "";
  return RELEASE_TAG.test(first) ? first : null;
}

/** The running build's stamp, from `<meta name="build">`; null when the page has none (the dev server). */
export function runningBuild(doc: Pick<Document, "querySelector"> = document): string | null {
  const content = doc.querySelector('meta[name="build"]')?.getAttribute("content")?.trim() ?? "";
  return content === "" ? null : content;
}
