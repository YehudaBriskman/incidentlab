import { test } from "node:test";
import assert from "node:assert/strict";
import { caseUnassigned, eventCaseOf, eventCasePatch, eventDate } from "./class-event-case.ts";

const NOW = Date.parse("2026-12-03T21:30:00Z"); // 23:30 in Jerusalem
const schedule = { timezone: "Asia/Jerusalem", defaultCaseId: "3am-outage", days: { "2026-12-04": "ghost-in-the-network" } };

test("the event's date is its start in the class's zone, else now", () => {
  assert.equal(eventDate(schedule, null, NOW), "2026-12-03");
  assert.equal(eventDate(schedule, "2026-12-03T22:30:00Z", NOW), "2026-12-04"); // after midnight in Jerusalem
  assert.equal(eventDate(undefined, null, NOW), "2026-12-03");
});

test("the event's case is the case of the day on its date, else the default", () => {
  assert.equal(eventCaseOf({ schedule }, null, NOW), "3am-outage");
  assert.equal(eventCaseOf({ schedule }, "2026-12-03T22:30:00Z", NOW), "ghost-in-the-network");
  assert.equal(eventCaseOf({}, null, NOW), null);
});

test("an event case is unassigned only against a non-empty list", () => {
  assert.equal(caseUnassigned({ caseIds: [] }, "x"), false);
  assert.equal(caseUnassigned({ caseIds: ["a"] }, "x"), true);
  assert.equal(caseUnassigned({ caseIds: ["a", "x"] }, "x"), false);
});

test("the patch sets the day and adds the case to the assigned ones, and nothing that is already right", () => {
  const cls = { schedule, caseIds: ["3am-outage"] };
  assert.deepEqual(eventCasePatch(cls, null, "first-shift", NOW, "UTC"), {
    schedule: { timezone: "Asia/Jerusalem", defaultCaseId: "3am-outage", days: { "2026-12-04": "ghost-in-the-network", "2026-12-03": "first-shift" } },
    caseIds: ["3am-outage", "first-shift"],
  });
  // already the day's case and assigned: nothing to change
  assert.deepEqual(eventCasePatch({ schedule, caseIds: ["ghost-in-the-network"] }, "2026-12-03T22:30:00Z", "ghost-in-the-network", NOW, "UTC"), {});
  // every public case counts: the list stays empty
  assert.equal(eventCasePatch({ schedule, caseIds: [] }, null, "first-shift", NOW, "UTC").caseIds, undefined);
  // no schedule yet: one in the fallback zone
  assert.deepEqual(eventCasePatch({}, null, "first-shift", NOW, "UTC").schedule, { timezone: "UTC", defaultCaseId: null, days: { "2026-12-03": "first-shift" } });
});
