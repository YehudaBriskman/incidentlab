// The detail the server writes for a case or upload audit entry (AuthorController) is an English sentence. The
// console shows it in the reader's language (B-15), so this reads it back into parts; the view words them. Anything
// it does not recognise comes back as `null` and the console shows the raw detail, as before.

export type CaseDetail =
  | { kind: "upload"; chunks: number }
  | { kind: "draft"; version: number; answersChanged: boolean }
  | { kind: "published"; version: number; previous: number | null; answersAccepted: boolean; private: boolean }
  | { kind: "submitted"; version: number | null }
  | { kind: "reviewed"; approved: boolean; note: string }
  | { kind: "trashed" }
  | { kind: "restored"; status: string };

/** `detail` without the "(by …)" suffix (auditText's detailWithoutActor). */
export function parseCaseDetail(action: string, detail: string): CaseDetail | null {
  let m: RegExpExecArray | null;
  switch (action) {
    case "case.upload":
      m = /^upload \S+ started, (\d+) chunk\(s\) to send$/.exec(detail);
      return m ? { kind: "upload", chunks: Number(m[1]) } : null;
    case "case.draft":
      m = /^draft v(\d+) stored from upload \S+?(, answer key changed)?$/.exec(detail);
      return m ? { kind: "draft", version: Number(m[1]), answersChanged: m[2] !== undefined } : null;
    case "case.publish":
    case "case.rollback":
      m = /^v(\d+) published \((?:first publish|was v(\d+))\)(, answer changes accepted)?(, private)?$/.exec(detail);
      return m ? { kind: "published", version: Number(m[1]), previous: m[2] === undefined ? null : Number(m[2]), answersAccepted: m[3] !== undefined, private: m[4] !== undefined } : null;
    case "case.review-submit":
      m = /^(?:v(\d+) )?submitted for review/.exec(detail);
      return m ? { kind: "submitted", version: m[1] === undefined ? null : Number(m[1]) } : null;
    case "case.review-approve":
    case "case.review-reject":
      m = /^(approved, now public|rejected)(?:[:;,.]?\s*(.*))?$/.exec(detail);
      return m ? { kind: "reviewed", approved: m[1] !== "rejected", note: (m[2] ?? "").trim() } : null;
    case "case.delete":
      return /^moved to trash \S+$/.test(detail) ? { kind: "trashed" } : null;
    case "case.restore":
      m = /^restored as (\S+)$/.exec(detail);
      return m ? { kind: "restored", status: m[1] ?? "" } : null;
    default:
      return null;
  }
}
