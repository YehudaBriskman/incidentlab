import { test } from "node:test";
import assert from "node:assert/strict";
import { commandLockedUntil, toolStages } from "./command-stage.ts";

const questions = [
  { id: "q1", stage: { tools: ["grep-404"] } },
  { id: "q2", stage: { tools: ["grep-404", "first-by-time"] } },
  { id: "q3", stage: { tools: [] } },
  { id: "q4", stage: { tools: ["json-two-fields"] } },
  { id: "q5" },
];

test("a stage's command is bought only on that stage; a command no stage lists on any (audit D-02)", () => {
  const owners = toolStages(questions);
  assert.deepEqual(owners.get("grep-404"), ["q1", "q2"]);
  assert.equal(commandLockedUntil(owners.get("grep-404"), "q2"), null);
  assert.equal(commandLockedUntil(owners.get("json-two-fields"), "q1"), 4);
  assert.equal(commandLockedUntil(owners.get("first-by-time"), "q3"), 2, "a passed stage: the stage it belonged to");
  assert.equal(commandLockedUntil(owners.get("generic"), "q3"), null);
});
