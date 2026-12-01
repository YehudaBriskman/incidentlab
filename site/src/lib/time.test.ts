import { test } from "node:test";
import assert from "node:assert/strict";
import { formatClock, formatCountdown, formatDuration, formatRelative, formatTimeOfDay } from "./time.ts";

test("clocks and countdowns", () => {
  assert.equal(formatClock(0), "00:00");
  assert.equal(formatClock(3_723_000), "1:02:03");
  assert.equal(formatCountdown(500, "en"), "00:01");
  assert.equal(formatCountdown(((2 * 24 + 4) * 3600 + 300) * 1000, "en"), "2d 4h 5m");
});

test("durations: two units at most, a dash when missing, the caller's under-a-minute label", () => {
  assert.equal(formatDuration(null, "en"), "—");
  assert.equal(formatDuration(0, "en"), "0 secs");
  assert.equal(formatDuration(5303, "en"), "1 hr 28 mins");
  assert.equal(formatDuration(3600, "en"), "1 hr");
  assert.equal(formatDuration(42, "en", "< 1 min"), "< 1 min");
  assert.match(formatDuration(600, "he"), /10/);
});

test("relative times, past and future", () => {
  const now = Date.parse("2026-12-01T12:00:00Z");
  assert.equal(formatRelative(null, now, "en"), "—");
  assert.equal(formatRelative(now - 3000, now, "en"), "now");
  assert.equal(formatRelative(now - 6 * 60_000, now, "en"), "6 min ago");
  assert.equal(formatRelative("2026-12-07T12:00:00Z", now, "en"), "in 6 days");
  assert.doesNotMatch(formatRelative(now + 2 * 3_600_000, now, "he"), /\(2\)/);
});

test("time of day is a 24-hour clock", () => {
  assert.match(formatTimeOfDay(Date.now(), "en"), /^\d\d:\d\d:\d\d$/);
});
