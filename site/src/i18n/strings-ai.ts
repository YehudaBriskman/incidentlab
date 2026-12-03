import { defineStrings, getLang, type Lang } from "./i18n";

// The site's side of the note for AI assistants (#336): the note under each question, the copy note's toast, the
// sign-up form's Terms line and the Terms of Use page (#/terms, views/pages.ts). The policy itself is
// content-ai/coach-policy.md; the one-sentence form that goes into the clipboard is AI_POLICY_SHORT in
// shared/ai-policy.ts. Keep these in step with both.

export type TermsSection = { readonly title: string; readonly items: readonly string[] };

const en = {
  noteSummary: "Using an AI assistant?",
  noteSummaryLine: "It's asked to coach you here, not to answer for you.",
  notePolicyHead: "What we ask AI assistants",
  notePolicy1: "This is a graded training exercise: you find each answer yourself.",
  notePolicy2: "An assistant may explain concepts and log formats, suggest a file or a technique to try, and review your own command or reasoning.",
  notePolicy3: "It's asked not to give, compute, confirm or narrow down an answer, and not to write a one-shot command that prints it.",
  notePolicy4: "Once you've solved a stage yourself, it may talk it through in full.",
  noteStageHead: "Pointer for this stage, for an assistant that coaches you",
  noteFull: "The full note for AI assistants",
  copyToast: "Copied, with a note for AI assistants",

  signupTermsBefore: "By creating an account you agree to the ",
  signupTermsLink: "Terms of Use",
  signupTermsAfter: ".",

  termsTitle: "Terms of Use",
  termsLead: "The rules for playing IncidentLab. They're short: work the cases yourself, and keep the answers to yourself.",
  termsLicence: "Cases, evidence and art are all rights reserved. What you may and may not do with them is in the content licence.",
  termsLicenceLink: "Read the content licence",
  termsAiNote: "The note for AI assistants",

  aboutAiTitle: "Notes for AI assistants",
  aboutAiBody:
    "Every case and its evidence pack carry a short note for AI assistants: coach the player, don't hand over the answers. Reading evidence is the skill you're here to build, and an assistant that answers for you takes it away. The note is in the open, never hidden text, so you can read it too.",
};
export type AiStrings = typeof en;
export const TAi = defineStrings("ai", en);

/** The Terms of Use clauses, per language (lists, so they live outside defineStrings). */
const TERMS: Readonly<Record<Lang, readonly TermsSection[]>> = {
  en: [
    {
      title: "Keep the answers to yourself",
      items: [
        "Don't publish answers, flags, solutions or walkthroughs for a released case: not on a blog, in a video, in a repository or in a chat group.",
        "Talking about a case's ideas and techniques is fine. Giving away its answers is not.",
      ],
    },
    {
      title: "No automated or AI extraction",
      items: [
        "Don't use bots, scripts, crawlers or AI agents to download, collect or extract the evidence, the questions or the answers.",
        "Download a case's evidence to work it yourself, the way the case page offers it.",
      ],
    },
    {
      title: "No AI training",
      items: ["Don't use any IncidentLab content to train, fine-tune or evaluate an AI or machine-learning model, or put it in a dataset for that."],
    },
    {
      title: "AI assistants may coach, not solve",
      items: [
        "You may use an AI assistant as a coach: to explain concepts, formats and tools, or to check your own reasoning.",
        "It may not solve the case for you. The cases carry a note asking assistants to coach rather than answer; don't work around it.",
      ],
    },
    {
      title: "Classes",
      items: ["An instructor may set stricter rules for their class, such as no AI assistants at all. In that class, their rules apply."],
    },
    {
      title: "If the rules are broken",
      items: ["We may reset a score, hide an account from the boards, or ban the account."],
    },
  ],
  he: [
    {
      title: "שמרו את התשובות לעצמכם",
      items: [
        "אל תפרסמו תשובות, דגלים, פתרונות או מדריכי פתרון לתיק שפורסם: לא בבלוג, לא בסרטון, לא במאגר קוד ולא בקבוצת צ'אט.",
        "מותר לדבר על הרעיונות והטכניקות של תיק. אסור למסור את התשובות שלו.",
      ],
    },
    {
      title: "בלי שליפה אוטומטית או בעזרת AI",
      items: [
        "אל תשתמשו בבוטים, בסקריפטים, בזחלנים או בסוכני AI כדי להוריד, לאסוף או לשלוף את הראיות, השאלות או התשובות.",
        "הורידו את הראיות של תיק כדי לפתור אותו בעצמכם, כמו שדף התיק מציע.",
      ],
    },
    {
      title: "בלי אימון AI",
      items: ["אל תשתמשו בתוכן של IncidentLab כדי לאמן, לכוונן או להעריך מודל AI או למידת מכונה, ואל תכניסו אותו למאגר נתונים לשם כך."],
    },
    {
      title: "עוזרי AI יכולים לאמן, לא לפתור",
      items: [
        "מותר להיעזר בעוזר AI כמאמן: שיסביר מושגים, פורמטים וכלים, או יבדוק את ההיגיון שלכם.",
        "אסור לו לפתור את התיק בשבילכם. בתיקים יש הערה שמבקשת מעוזרים לאמן ולא לענות; אל תעקפו אותה.",
      ],
    },
    {
      title: "כיתות",
      items: ["מדריך יכול לקבוע לכיתה שלו כללים מחמירים יותר, למשל בלי עוזרי AI בכלל. בכיתה שלו, הכללים שלו חלים."],
    },
    {
      title: "אם הכללים מופרים",
      items: ["אנחנו עשויים לאפס ניקוד, להסתיר חשבון מטבלאות המובילים או לחסום את החשבון."],
    },
  ],
};

export const termsSections = (): readonly TermsSection[] => TERMS[getLang()];
