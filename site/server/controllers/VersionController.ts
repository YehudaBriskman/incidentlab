// GET /api/version (#314): public, never reads the session, CDN-cached. A new deploy clears Netlify's CDN cache, so
// a long window costs nothing in freshness: the first request after a deploy reaches the new function.
import { versionBody, type DeployInfo } from "../release.ts";
import { publicJson, type PublicCache } from "./http.ts";

export const VERSION_CACHE: PublicCache = { maxAgeSeconds: 3600, staleSeconds: 86_400, tags: ["version"] };

export class VersionController {
  private readonly deploy: () => DeployInfo;

  constructor(deps: { deploy: () => DeployInfo }) {
    this.deploy = deps.deploy;
  }

  version(): Promise<Response> {
    return Promise.resolve(publicJson(versionBody(this.deploy()), VERSION_CACHE));
  }
}
