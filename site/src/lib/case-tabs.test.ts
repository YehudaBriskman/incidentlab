import { test } from "node:test";
import assert from "node:assert/strict";
import {
  caseTabHash,
  initialTab,
  legacyCaseRedirect,
  paneRedirect,
  readLastTab,
  stepTab,
  tabAvailability,
  tabFromQuery,
  usableTab,
  writeLastTab,
} from "./case-tabs.ts";

const q = (s: string): URLSearchParams => new URLSearchParams(s);

test("the tab comes from tab=, else the workbench's old pane=", () => {
  assert.equal(tabFromQuery(q("tab=evidence&f=a.log")), "evidence");
  assert.equal(tabFromQuery(q("pane=hints")), "hints");
  assert.equal(tabFromQuery(q("tab=debrief&pane=hints")), "debrief");
  assert.equal(tabFromQuery(q("tab=nope")), null);
  assert.equal(tabFromQuery(q("pane=debrief")), null);
});

test("old Explorer and Toolbox routes redirect to the tab and keep their query", () => {
  assert.equal(legacyCaseRedirect(["case", "ghost", "explorer"], q("f=deploy.log&q=ci:menu")), "#/case/ghost?tab=evidence&f=deploy.log&q=ci%3Amenu");
  assert.equal(legacyCaseRedirect(["case", "ghost", "toolbox"], q("")), "#/case/ghost?tab=commands");
  assert.equal(legacyCaseRedirect(["case", "ghost"], q("")), null);
  assert.equal(legacyCaseRedirect(["case", "ghost", "present"], q("")), null);
  assert.equal(legacyCaseRedirect(["cases"], q("")), null);
});

test("a pane= link is rewritten to tab=, keeping the rest", () => {
  assert.equal(paneRedirect("ghost", q("pane=commands")), "#/case/ghost?tab=commands");
  assert.equal(paneRedirect("ghost", q("tab=hints&pane=commands")), null);
  assert.equal(paneRedirect("ghost", q("f=x")), null);
});

test("caseTabHash puts tab first and drops a stale pane", () => {
  assert.equal(caseTabHash("a b", "hints", q("pane=commands&f=x.log&tab=evidence")), "#/case/a%20b?tab=hints&f=x.log");
});

test("the URL wins over the remembered tab, which wins over the stage default", () => {
  assert.equal(initialTab("commands", "evidence", "question"), "commands");
  assert.equal(initialTab(null, "evidence", "question"), "evidence");
  assert.equal(initialTab(null, null, "debrief"), "debrief");
});

test("visitors get three tabs; players get five with the debrief locked, and phones leave a locked debrief out", () => {
  assert.deepEqual(tabAvailability({ player: false, finished: false, narrow: false }), { question: "open", evidence: "open", commands: "open", hints: "hidden", debrief: "hidden" });
  assert.equal(tabAvailability({ player: true, finished: false, narrow: false }).debrief, "locked");
  assert.equal(tabAvailability({ player: true, finished: false, narrow: true }).debrief, "hidden");
  assert.equal(tabAvailability({ player: true, finished: true, narrow: true }).debrief, "open");
  assert.equal(usableTab("debrief", tabAvailability({ player: true, finished: false, narrow: false })), "question");
  assert.equal(usableTab("hints", tabAvailability({ player: false, finished: false, narrow: false })), "question");
});

test("arrow keys move among the open tabs, wrapping, and skip a locked one", () => {
  const avail = tabAvailability({ player: true, finished: false, narrow: false });
  assert.equal(stepTab("question", avail, "next"), "evidence");
  assert.equal(stepTab("hints", avail, "next"), "question");
  assert.equal(stepTab("question", avail, "prev"), "hints");
  assert.equal(stepTab("commands", avail, "first"), "question");
  assert.equal(stepTab("question", avail, "last"), "hints");
});

test("the last tab per case round-trips through storage and ignores junk", () => {
  const data = new Map<string, string>();
  const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
  writeLastTab("ghost", "commands", store);
  assert.equal(readLastTab("ghost", store), "commands");
  assert.equal(readLastTab("other", store), null);
  data.set("il.caseTab.ghost", "evil");
  assert.equal(readLastTab("ghost", store), null);
  const broken = { getItem: (): string | null => { throw new Error("blocked"); } };
  assert.equal(readLastTab("ghost", broken), null);
});
