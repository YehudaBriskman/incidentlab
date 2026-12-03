// What is deployed (#313, #314). The release number is in the code (version.ts); the build stamp and deploy time are
// per deploy, so scripts/deploy.sh records them as the site's INCIDENTLAB_BUILD and INCIDENTLAB_DEPLOYED_AT
// environment variables just before it deploys (Netlify binds a function's environment at deploy time, so each deploy
// keeps its own values, and a rollback brings its own back). Unset locally and in tests: build and deployedAt are null.
import type { VersionResponse } from "../shared/contract.ts";
import { APP_VERSION } from "./version.ts";

export type DeployInfo = { readonly build: string | null; readonly deployedAt: string | null };

export const NO_DEPLOY_INFO: DeployInfo = { build: null, deployedAt: null };

const clean = (value: string | undefined, max: number): string | null => {
  const v = value?.trim() ?? "";
  return v === "" ? null : v.slice(0, max);
};

/** The deploy info in an environment (api.mts passes process.env). Pure. */
export const deployInfoFromEnv = (env: Readonly<Record<string, string | undefined>>): DeployInfo => {
  const deployedAt = clean(env.INCIDENTLAB_DEPLOYED_AT, 40);
  return {
    build: clean(env.INCIDENTLAB_BUILD, 80),
    deployedAt: deployedAt !== null && Number.isFinite(Date.parse(deployedAt)) ? deployedAt : null,
  };
};

/** The release tag of this code: `v` + APP_VERSION. */
export const releaseTag = (): string => `v${APP_VERSION}`;

export const versionBody = (deploy: DeployInfo): VersionResponse => ({ version: releaseTag(), build: deploy.build });
