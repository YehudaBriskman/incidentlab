// The audit log in words (#241): every action code becomes a sentence that names who did it and to whom, in
// English and Hebrew (strings-tools `admAuditSentence`), plus a short extra (the new role, the renamed name, the
// fields a class edit changed). Names are user-authored: they go in <bdi> elements as text, never as HTML.
// The raw code, ids and detail stay available for the expandable row and the CSV.
import { AUDIT_ADMIN_ACTOR, type AuditEntry } from "../../../shared/contract";
import { T } from "../../i18n/strings-tools";
import { h } from "../../lib/dom";
import { caseTitle } from "./caseInfo";
import { parseCaseDetail } from "../../lib/audit-case-detail";

/** The groups the log's filter offers. */
export const AUDIT_CATEGORIES = ["account", "class", "case", "site"] as const;
export type AuditCategory = (typeof AUDIT_CATEGORIES)[number];

export function auditCategory(action: string): AuditCategory {
  const head = action.split(".")[0] ?? "";
  if (head === "account" || head === "author") return "account";
  if (head === "class") return "class";
  if (head === "case" || head === "progress") return "case";
  return "site";
}

/** Account ids in a class member detail ("<id>", "<id>,<id>", "<id>=admin"), before the "by …" suffix. */
const ID = /^[0-9A-Za-z]{12}$/;
function memberIds(detail: string): string[] {
  return (detail.split(" ")[0] ?? "")
    .split(",")
    .map((p) => p.split("=")[0] ?? "")
    .filter((id) => ID.test(id));
}

/** The detail without the server's "by <name>" / "(by <name>)" suffix: the sentence already names the actor. */
export function detailWithoutActor(detail: string | null): string {
  if (detail === null) return "";
  return detail.replace(/\s*\(by [^)]*\)\s*$/, "").replace(/(^|\s)by \S.*$/, "").trim();
}

/** What a sentence is built from: the template key and the names it puts in. */
type Parts = { key: string; actor: string; target: string; member: string; caseName: string; extra: string };

function partsOf(e: AuditEntry, names: ReadonlyMap<string, string>): Parts {
  const name = (id: string | null, gone: string): string => (id === null ? gone : (names.get(id) ?? gone));
  const actor =
    e.actor === null ? T().admAuditSomeone : e.actor === AUDIT_ADMIN_ACTOR ? T().admActorOwner : name(e.actor, T().admActorGone);
  const head = e.action.split(".")[0] ?? "";
  // Class and author writes end their detail with "by <name>"; other details (a ban reason) are kept whole.
  const detail = head === "class" || head === "case" ? detailWithoutActor(e.detail) : (e.detail ?? "");
  const ids = e.detail === null ? [] : memberIds(e.detail);
  const member = ids.length === 0 ? T().admActorGone : ids.map((id) => names.get(id) ?? T().admActorGone).join(", ");
  let key = e.action;
  let target = "";
  let caseName = "";
  let extra = "";
  if (head === "class") target = name(e.target, T().admAuditGoneClass);
  else if (head === "account" || head === "author" || e.action === "progress.restart") target = name(e.target, T().admActorGone);
  if (head === "case") caseName = e.target === null ? "" : caseTitle(e.target);
  switch (e.action) {
    case "class.join":
      if (detail.startsWith("pending")) key = "class.join.pending";
      break;
    case "class.update":
      extra = detail
        .split(",")
        .filter((f) => f !== "")
        .map((f) => T().admAuditClassField(f))
        .join(", ");
      break;
    case "class.member.role":
      extra = T().admAuditRole(e.detail?.split(" ")[0]?.split("=")[1] ?? "");
      break;
    case "class.limits":
      extra = detail.replace(/^memberLimit=/, "");
      break;
    case "account.role":
      extra = T().admAuditRole(detail.split(" ")[0] ?? "");
      break;
    case "account.class-limit":
      extra = detail === "default" ? T().admAuditDefault : detail;
      break;
    case "account.rename":
      extra = detail.replace(" -> ", " → ");
      break;
    case "account.reject":
      extra = detail.replace(/^reason: /, "");
      break;
    case "account.guest-merge":
      extra = detail;
      break;
    case "progress.restart":
      caseName = e.detail === null ? "" : caseTitle(e.detail);
      break;
    case "progress.reset":
      if (e.detail === null || e.detail === "all cases") key = "progress.reset.all";
      else caseName = caseTitle(e.detail);
      break;
    case "event.save":
      extra = detail;
      break;
    default:
      // B-15: the server's English sentence in the reader's language when it is one we know; else as it is
      if (head === "case") {
        const parsed = parseCaseDetail(e.action, detail);
        extra = parsed === null ? detail : T().admAuditCaseDetail(parsed);
      }
  }
  return { key, actor, target, member, caseName, extra };
}

export type AuditText = {
  /** the sentence as nodes (names isolated in <bdi>) */
  readonly nodes: Node[];
  /** the same sentence as plain text (search, CSV, sort) */
  readonly text: string;
  /** a short extra after the sentence, or "" */
  readonly extra: string;
};

/** "ada_lovelace approved noa_shapira in Night shift" / "ada_lovelace: אישור noa_shapira בכיתה Night shift". */
export function auditText(e: AuditEntry, names: ReadonlyMap<string, string>): AuditText {
  const p = partsOf(e, names);
  const template = T().admAuditSentence(p.key) || T().admAuditUnknown;
  const values: Record<string, string> = { actor: p.actor, target: p.target, member: p.member, case: p.caseName, code: e.action };
  const nodes: Node[] = [];
  let text = "";
  for (const piece of template.split(/(\{[a-z]+\})/)) {
    const m = /^\{([a-z]+)\}$/.exec(piece);
    if (m === null) {
      if (piece !== "") nodes.push(document.createTextNode(piece));
      text += piece;
      continue;
    }
    const value = values[m[1] ?? ""] ?? "";
    nodes.push(m[1] === "code" ? h("code", { dir: "ltr" }, value) : h("bdi", { class: "audit-name" }, value));
    text += value;
  }
  return { nodes, text, extra: p.extra };
}
