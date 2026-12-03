import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCaseDetail } from "./audit-case-detail.ts";

test("the server's case audit sentences read back into parts", () => {
  assert.deepEqual(parseCaseDetail("case.upload", "upload 190cb1aa started, 30 chunk(s) to send"), { kind: "upload", chunks: 30 });
  assert.deepEqual(parseCaseDetail("case.draft", "draft v1 stored from upload 190cb1aa"), { kind: "draft", version: 1, answersChanged: false });
  assert.deepEqual(parseCaseDetail("case.draft", "draft v3 stored from upload 190cb1aa, answer key changed"), { kind: "draft", version: 3, answersChanged: true });
  assert.deepEqual(parseCaseDetail("case.publish", "v1 published (first publish)"), { kind: "published", version: 1, previous: null, answersAccepted: false, private: false });
  assert.deepEqual(parseCaseDetail("case.rollback", "v2 published (was v3), answer changes accepted, private"), { kind: "published", version: 2, previous: 3, answersAccepted: true, private: true });
  assert.deepEqual(parseCaseDetail("case.review-submit", "v4 submitted for review (the public version stays live)"), { kind: "submitted", version: 4 });
  assert.deepEqual(parseCaseDetail("case.review-submit", "submitted for review"), { kind: "submitted", version: null });
  assert.deepEqual(parseCaseDetail("case.review-approve", "approved, now public"), { kind: "reviewed", approved: true, note: "" });
  assert.deepEqual(parseCaseDetail("case.review-reject", "rejected: the stage 3 log is empty"), { kind: "reviewed", approved: false, note: "the stage 3 log is empty" });
  assert.deepEqual(parseCaseDetail("case.delete", "moved to trash t123"), { kind: "trashed" });
  assert.deepEqual(parseCaseDetail("case.restore", "restored as published"), { kind: "restored", status: "published" });
});

test("anything else stays raw", () => {
  assert.equal(parseCaseDetail("case.upload", "something new"), null);
  assert.equal(parseCaseDetail("case.classes", "classes a, b"), null);
  assert.equal(parseCaseDetail("account.role", "admin"), null);
});
