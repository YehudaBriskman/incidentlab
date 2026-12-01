import { test } from "node:test";
import assert from "node:assert/strict";
import type { Notice, Notices } from "../../shared/contract";
import { bringsClassNews } from "./notice-refresh.ts";

const notice = (id: string, kind: string, read = false): Notice => ({
  id,
  kind,
  createdAt: "2026-12-01T10:00:00.000Z",
  read,
  classId: null,
  className: null,
  caseId: null,
  caseTitle: null,
  note: null,
});
const inbox = (...items: Notice[]): Notices => ({ unread: items.filter((n) => !n.read).length, items });

test("a join decision the last copy did not have is class news", () => {
  assert.equal(bringsClassNews(inbox(), inbox(notice("a", "class-join-approved"))), true);
  assert.equal(bringsClassNews(inbox(), inbox(notice("a", "class-join-declined"))), true);
  // read in another tab since: still newer than this tab's copy
  assert.equal(bringsClassNews(inbox(), inbox(notice("a", "class-join-approved", true))), true);
});

test("a decision already in the copy, or a notice about something else, is not", () => {
  const known = notice("a", "class-join-approved");
  assert.equal(bringsClassNews(inbox(known), inbox({ ...known, read: true })), false);
  assert.equal(bringsClassNews(inbox(), inbox(notice("b", "case-review-approved"))), false);
  assert.equal(bringsClassNews(inbox(), inbox()), false);
});

test("without an earlier copy only an unread decision counts", () => {
  assert.equal(bringsClassNews(null, inbox(notice("a", "class-join-approved"))), true);
  assert.equal(bringsClassNews(null, inbox(notice("a", "class-join-approved", true))), false);
});
