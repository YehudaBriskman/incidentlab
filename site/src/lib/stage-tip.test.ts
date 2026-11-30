import { test } from "node:test";
import assert from "node:assert/strict";
import { tipPreset, tipQuery } from "./stage-tip.ts";

const PATHS = ["nginx/access.log", "app/checkout-service.log", "deploys/deploys.log", "access.log"];

test("the first named evidence file and the filter right after its bold kind", () => {
  const p = tipPreset("Open `nginx/access.log` and add a **regex** filter `\" 5\\d\\d ` to keep only 5xx lines.", PATHS);
  assert.deepEqual(p, { file: "nginx/access.log", steps: [{ kind: "regex", text: "\" 5\\d\\d " }], json: [] });
  assert.equal(tipQuery(p ?? { file: "", steps: [], json: [] }), new URLSearchParams([["f", "nginx/access.log"], ["q", "r:\" 5\\d\\d "]]).toString());
});

test("Hebrew tips: מכיל and a bold kind before a right-to-left mark", () => {
  assert.deepEqual(tipPreset("פתחו את `deploys/deploys.log` וסננו **contains** ‏`service=checkout`. אחר כך", PATHS)?.steps, [{ kind: "contains", text: "service=checkout" }]);
  assert.deepEqual(tipPreset("בחרו את `access.log` והוסיפו סינון **מכיל** ‏`deploy finished`.", PATHS)?.steps, [{ kind: "contains", text: "deploy finished" }]);
});

test("NOT steps, JSON conditions, and contains steps ignore case in the query", () => {
  const p = tipPreset("Open `nginx/access.log`, add a **regex** filter `x`, add **NOT** filters for `cid=-` and `cid=cus_synthetic`, then run it.", PATHS);
  assert.deepEqual(p?.steps, [{ kind: "regex", text: "x" }, { kind: "not", text: "cid=-" }]);
  const j = tipPreset("Open `app/checkout-service.log`, add the **JSON field filter** `msg = checkout.start` and look.", PATHS);
  assert.deepEqual(j?.json, ["msg = checkout.start"]);
  assert.match(tipQuery({ file: "a", steps: [{ kind: "not", text: "b" }], json: [] }), /q=ni%3Ab/);
});

test("placeholders, later sentences, later files and far-off spans are left out", () => {
  assert.deepEqual(tipPreset("In `app/checkout-service.log`, add the **JSON field filter** `order = <your stage 3 order>` plus `msg = x`.", PATHS)?.json, []);
  assert.deepEqual(tipPreset("Open `nginx/access.log`. Then add a **regex** filter `y`.", PATHS)?.steps, []);
  assert.deepEqual(tipPreset("Open `nginx/access.log` and `deploys/deploys.log` with a **contains** filter `z`", PATHS)?.steps, []);
  assert.deepEqual(tipPreset("Open `nginx/access.log` and filter **contains** the deploy id from stage 3 (`dep-...`)", PATHS)?.steps, []);
});

test("no preset without a file of the case", () => {
  assert.equal(tipPreset("Open each `nodes/*.journal.log` and add a **contains** filter `Killed`.", PATHS), null);
  assert.equal(tipPreset("", PATHS), null);
});
