// The site's side of the AI-assistant policy (#336): robots.txt and the evidence gate share one list of AI user
// agents, the evidence gate refuses them, and the case-content API carries the policy note.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { CaseContentResponseSchema } from "../../shared/case-records.ts";
import { AI_POLICY_SHORT, AI_TRAINING_CRAWLERS, AI_USER_FETCHERS, aiAgentOf, aiPolicyFor, robotsTxt } from "../../shared/ai-policy.ts";
import { InMemoryByteStore } from "../repositories/ByteStore.ts";
import { CaseRepository, EvidenceChunkRepository } from "../repositories/case-repository.ts";
import { InMemoryKvStore } from "../repositories/KvStore.ts";
import { EvidenceService } from "../services/evidenceStream.ts";
import { createApp } from "../router.ts";
import { seedCase } from "./case-fixtures.ts";
import { AccountRecordSchema } from "../domain/types.ts";
import { ADMIN_KEY, SECRETS, createHarness } from "./helpers.ts";

const setup = () => {
  const kv = new InMemoryKvStore();
  const bytes = new InMemoryByteStore();
  const cases = new CaseRepository(kv);
  const chunks = new EvidenceChunkRepository(bytes);
  const evidence = new EvidenceService({ cases, chunks });
  const app = createApp({ store: kv, bytes, staticSecrets: SECRETS, adminKey: () => ADMIN_KEY });
  return { evidence, app, repos: { cases, chunks } };
};

test("robots.txt is exactly what ai-policy.ts renders, so it and the evidence gate name the same agents", async () => {
  const onDisk = await readFile(new URL("../../public/robots.txt", import.meta.url), "utf8");
  assert.equal(onDisk, robotsTxt(), "regenerate site/public/robots.txt from robotsTxt() in site/shared/ai-policy.ts");
  for (const name of [...AI_TRAINING_CRAWLERS, ...AI_USER_FETCHERS]) assert.match(onDisk, new RegExp(`^User-agent: ${name}$`, "m"));
  // search stays allowed, the API stays out for everyone, fetchers lose only the evidence (and the API)
  assert.match(onDisk, /User-agent: \*\nAllow: \/\nDisallow: \/api\//);
  assert.match(onDisk, /User-agent: Perplexity-User\nDisallow: \/evidence\/\nDisallow: \/api\//);
});

test("aiAgentOf matches the tokens inside real user-agent strings, and leaves browsers and search bots alone", () => {
  assert.equal(aiAgentOf("Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)"), "ClaudeBot");
  assert.equal(aiAgentOf("Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot"), "ChatGPT-User");
  assert.equal(aiAgentOf("Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)"), "GPTBot");
  assert.equal(aiAgentOf("claude-user"), "Claude-User", "case-insensitive");
  assert.equal(aiAgentOf("meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)"), "meta-externalagent");
  assert.equal(aiAgentOf("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"), null);
  assert.equal(aiAgentOf("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"), null);
  assert.equal(aiAgentOf(null), null);
  assert.equal(aiAgentOf(""), null);
});

test("the evidence gate answers known AI agents with a 403 that states the policy, and serves everyone else", async () => {
  const s = setup();
  await seedCase(s.repos, { id: "gated", files: [{ path: "a.log", bytes: new TextEncoder().encode("one line\n") }] });
  const get = (path: string, ua?: string): Promise<Response> =>
    s.evidence.respond(new Request(`http://localhost/evidence/db/${path}`, { headers: ua === undefined ? {} : { "user-agent": ua } }));
  const browser = await get("gated/v1/files/a.log", "Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0");
  assert.equal(browser.status, 200);
  assert.equal(browser.headers.get("tdm-reservation"), "1");
  for (const ua of ["Mozilla/5.0 (compatible; ClaudeBot/1.0)", "Mozilla/5.0; compatible; Perplexity-User/1.0", "CCBot/2.0 (https://commoncrawl.org/faq/)"]) {
    for (const path of ["gated/v1/files/a.log", "gated/v1.zip", "gated/v9/files/missing.log"]) {
      const res = await get(path, ua);
      assert.equal(res.status, 403, `${ua} on ${path}`);
      assert.equal(res.headers.get("cache-control"), "no-store", "a refusal is never cached for other visitors");
      assert.match(await res.text(), /coach[\s\S]*not solve[\s\S]*\/llms\.txt/);
    }
  }
});

test("the case-content API carries the AI policy note in the served language", async () => {
  const s = setup();
  await seedCase(s.repos, { id: "noted", langs: ["en", "he"] });
  await seedCase(s.repos, { id: "english", langs: ["en"] });
  const read = async (path: string) => CaseContentResponseSchema.parse(await (await s.app.handle(new Request(`http://localhost/api${path}`), "10.0.0.1")).json());
  const en = await read("/cases/noted/content");
  assert.equal(en.aiPolicy, aiPolicyFor("en"));
  assert.ok(en.aiPolicy?.startsWith(AI_POLICY_SHORT.en));
  assert.match(en.aiPolicy ?? "", /\/llms\.txt$/);
  assert.equal((await read("/cases/noted/content?lang=he")).aiPolicy, aiPolicyFor("he"));
  assert.equal((await read("/cases/english/content?lang=he")).aiPolicy, aiPolicyFor("en"), "follows the language actually served");
});

test("termsAcceptedAt: set by a sign-up and by a guest's upgrade, null for a guest, defaulted on older records", async () => {
  const store = new InMemoryKvStore();
  const harness = createHarness({ store });
  const accountOf = async (id: string) => AccountRecordSchema.parse((await store.get(`account:${id}`))?.data);
  const idOf = async (res: Response): Promise<string> => ((await res.json()) as { account: { id: string } }).account.id;

  const signedUp = await harness.client().call("/auth/register", { body: { username: "Terms1", password: "hunter2hunter2" } });
  assert.equal(signedUp.status, 201);
  const id = await idOf(signedUp);
  assert.match((await accountOf(id)).termsAcceptedAt ?? "", /^\d{4}-\d\d-\d\dT/);

  const guest = harness.client("10.0.0.7");
  const gid = await idOf(await guest.call("/guest", { body: {} }));
  assert.equal((await accountOf(gid)).termsAcceptedAt, null);
  assert.equal((await guest.call("/auth/upgrade", { body: { username: "Terms2", password: "hunter2hunter2" } })).status, 200);
  assert.notEqual((await accountOf(gid)).termsAcceptedAt, null);

  const { termsAcceptedAt: _dropped, ...older } = await accountOf(id);
  assert.equal(AccountRecordSchema.parse(older).termsAcceptedAt, null, "additive: a record saved before it parses");
});

test("index.html carries the policy meta and the TDM reservation; tdmrep.json reserves the whole site", async () => {
  const index = await readFile(new URL("../../index.html", import.meta.url), "utf8");
  const meta = /<meta name="ai-policy" content="([^"]*)" \/>/.exec(index)?.[1];
  assert.equal(meta, aiPolicyFor("en"), "index.html's ai-policy meta is aiPolicyFor(\"en\")");
  assert.match(index, /<meta name="tdm-reservation" content="1" \/>/);
  const tdm = JSON.parse(await readFile(new URL("../../public/.well-known/tdmrep.json", import.meta.url), "utf8")) as unknown;
  assert.deepEqual(tdm, [{ location: "/*", "tdm-reservation": 1 }]);
  const toml = await readFile(new URL("../../../netlify.toml", import.meta.url), "utf8");
  assert.match(toml, /^\s*tdm-reservation = "1"$/m, "the header on every page Netlify serves");
});

test("llms.txt and ai.txt are what scripts/ai-notes.mts renders from content-ai/coach-policy.md", async () => {
  const { renderAiTxt, renderLlmsTxt } = await import("../../../scripts/ai-notes.mts");
  const policy = await readFile(new URL("../../../content-ai/coach-policy.md", import.meta.url), "utf8");
  const read = (name: string): Promise<string> => readFile(new URL(`../../public/${name}`, import.meta.url), "utf8");
  assert.equal(await read("llms.txt"), renderLlmsTxt(policy), "run: node --experimental-strip-types scripts/ai-notes.mts --site");
  assert.equal(await read("ai.txt"), renderAiTxt(policy));
  const llms = await read("llms.txt");
  assert.match(llms, /^# IncidentLab\n\n> /);
  assert.match(llms, /LICENSE-CONTENT\.md/);
  assert.match(llms, /docs\/primers\//);
  assert.doesNotMatch(llms, /These files are an evidence pack/);
});
