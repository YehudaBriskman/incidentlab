// The build stamp (#313, #314): a release build names its tag and commit, any other build its commit alone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { formatBuildStamp, runningBuild, stampVersion } from "./build-stamp.ts";

test("a build from a release tag is stamped with the tag and the commit", () => {
  assert.equal(formatBuildStamp("v1.0.0", "0123456789ab"), "v1.0.0 (0123456789ab)");
  assert.equal(formatBuildStamp(" v12.3.45\n", "abc"), "v12.3.45 (abc)");
});

test("any other build is stamped with the commit alone", () => {
  assert.equal(formatBuildStamp(null, "0123456789ab"), "0123456789ab");
  assert.equal(formatBuildStamp("", "0123456789ab-dirty"), "0123456789ab-dirty");
  for (const notATag of ["1.0.0", "v1.0", "v1.0.0-rc.1", "release-1", "v1.0.0 extra"]) {
    assert.equal(formatBuildStamp(notATag, "abc"), "abc", notATag);
  }
});

test("stampVersion reads the tag back, and null for an untagged build", () => {
  assert.equal(stampVersion("v1.2.3 (0123456789ab)"), "v1.2.3");
  assert.equal(stampVersion(formatBuildStamp("v2.0.0", "abc")), "v2.0.0");
  assert.equal(stampVersion("0123456789ab"), null);
  assert.equal(stampVersion(""), null);
});

test("runningBuild reads <meta name=\"build\">, null without one", () => {
  const doc = (content: string | null): Pick<Document, "querySelector"> => ({
    querySelector: () => (content === null ? null : ({ getAttribute: () => content } as unknown as Element)),
  });
  assert.equal(runningBuild(doc("v1.0.0 (abc)")), "v1.0.0 (abc)");
  assert.equal(runningBuild(doc("  ")), null);
  assert.equal(runningBuild(doc(null)), null);
});
