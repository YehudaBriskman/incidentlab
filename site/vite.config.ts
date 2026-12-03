import { execFileSync } from "node:child_process";
import { defineConfig, type Plugin } from "vite";
import { RELEASE_TAG, formatBuildStamp } from "./src/lib/build-stamp.ts";

/*
 * No case content is bundled (#68): the catalog, case content and evidence all come from the content API
 * (src/content/load.ts), and paid content (hint texts, runnable commands) only from the game API after
 * charging. scripts/check-bundle.mjs fails the build if any case JSON, paid string or answer reaches dist.
 */

const git = (...args: string[]): string => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

/** The commit this build came from (BUILD_SHA wins, then git; "-dirty" marks uncommitted changes). */
const buildSha = (): string => {
  const fromEnv = process.env.BUILD_SHA?.trim();
  if (fromEnv) return fromEnv;
  try {
    return git("rev-parse", "--short=12", "HEAD") + (git("status", "--porcelain") === "" ? "" : "-dirty");
  } catch {
    return "unknown";
  }
};

/**
 * The release tag this build came from (#313): BUILD_TAG wins (scripts/deploy.sh passes the tag it checked), then the
 * `v*` tag on HEAD, but only for a clean tree, so a dirty build never claims a release. Null otherwise.
 */
const buildTag = (sha: string): string | null => {
  const fromEnv = process.env.BUILD_TAG?.trim();
  if (fromEnv) return fromEnv;
  if (sha.endsWith("-dirty")) return null;
  try {
    const tags = git("tag", "--points-at", "HEAD", "--list", "v*").split("\n").filter((t) => RELEASE_TAG.test(t));
    return tags.sort((a, b) => b.localeCompare(a, "en", { numeric: true }))[0] ?? null;
  } catch {
    return null;
  }
};

/**
 * Stamps `<meta name="build">` so anyone can tell what is live (view source, the footer, or the smoke test):
 * `v1.2.3 (sha)` for a release build, the sha otherwise (src/lib/build-stamp.ts).
 */
const buildStampPlugin = (): Plugin => {
  const sha = buildSha();
  const stamp = formatBuildStamp(buildTag(sha), sha);
  return {
    name: "incidentlab-build-stamp",
    transformIndexHtml: () => [{ tag: "meta", attrs: { name: "build", content: stamp }, injectTo: "head" }],
  };
};

/**
 * Names the Hebrew strings chunk in `<meta name="il-he">` (#244): public/settings-boot.js preloads it before the
 * app's own code runs, for Hebrew visitors only, so the Hebrew tables cost no extra round trip.
 */
const hebrewPreloadPlugin = (): Plugin => ({
  name: "incidentlab-hebrew-preload",
  transformIndexHtml: {
    order: "post",
    handler: (_html, ctx) => {
      const chunk = Object.values(ctx.bundle ?? {}).find((c) => c.type === "chunk" && c.facadeModuleId?.endsWith("/src/i18n/he/core.ts") === true);
      return chunk === undefined ? [] : [{ tag: "meta", attrs: { name: "il-he", content: `/${chunk.fileName}` }, injectTo: "head-prepend" }];
    },
  },
});

export default defineConfig({
  base: "/",
  plugins: [buildStampPlugin(), hebrewPreloadPlugin()],
  build: {
    outDir: "dist",
    sourcemap: false,
    rollupOptions: {
      output: {
        // zod changes rarely: its own long-cached chunk, so a deploy does not make every visitor fetch it again (#244)
        manualChunks: (id: string): string | undefined => (/[\\/]node_modules[\\/]zod[\\/]/.test(id) ? "zod" : undefined),
      },
    },
  },
});
