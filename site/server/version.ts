// The release this code is (#313, #314). scripts/release.sh sets it together with site/package.json's `version`
// in the "chore(release): vX.Y.Z" commit it tags, so a build from tag vX.Y.Z always says X.Y.Z here
// (server/test/version.test.ts holds the two equal). Between releases main keeps the last release's number.
export const APP_VERSION = "1.1.1";
