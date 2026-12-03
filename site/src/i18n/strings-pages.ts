import { defineStrings, getLang, type Lang } from "./i18n";

// The static About and Privacy pages (#225): #/about and #/privacy (views/pages.ts). Every statement on the Privacy
// page describes what the server and the client actually do; change it together with the code it describes:
// - account record: username, scrypt password hash, recovery-code hash (server/domain/types.ts AccountRecordSchema)
// - guests deleted after 30 days idle (GUEST_IDLE_DAYS, server/services/AccountHygieneService.ts)
// - rate limits keyed by a SHA-256 of the network address, swept within a day (RateLimiter, RATE_LIMIT_STALE_MS)
// - deletes are soft for 7 days (TrashService); the global board is opt-in (showOnGlobalBoard defaults to false).
// - the copy note (#336) is client-only: lib/copy-note.ts edits the clipboard on a copy event and sends nothing.

export type InfoSection = { readonly title: string; readonly items: readonly string[] };

const en = {
  aboutTitle: "About IncidentLab",
  aboutLead:
    "IncidentLab is a free training site for incident forensics. Each case is a fictional company's outage with realistic evidence: logs, metrics, chat and a git history. You work it end to end, one question at a time, until you can name the root cause.",
  howTitle: "How a case works",
  whoTitle: "Who it's for",
  whoBody:
    "Engineers who want practice reading production evidence, and instructors who run classes and event nights. A class gets its own board, schedule and events.",
  costTitle: "What it costs",
  costBody:
    "Nothing. There are no ads and no paid tier, and you don't need an email address: play as a guest, or create an account with a username and a password.",
  aboutMore: "How your data is handled is on the privacy page.",
  browseCases: "Browse all cases",

  privacyTitle: "Privacy",
  privacyLead: "What IncidentLab stores about you, what it doesn't, and for how long.",
  // The accessibility statement (#/accessibility), moved from the standalone public/accessibility.html.
  a11yUpdated: "Last updated: 26 November 2026",
  a11yScopeTitle: "Scope and commitment",
  a11yScopeBody:
    "This statement covers the IncidentLab website and web app: home, sign-up and sign-in, case play, the Explorer, stats, the leaderboard and the instructor dashboard. We want everyone, including people with disabilities, to be able to learn and practise here.",
  a11yStandardTitle: "Standard and status",
  a11yStandardTarget: "Target: WCAG 2.2 Level AA and Israeli Standard IS 5568 Level AA.",
  a11yStatus: "Status: partially conforms.",
  a11yStatusNote: "Some content does not yet fully meet the standard; see the known limitations below.",
  a11yDoneTitle: "What we have done",
  a11yDone1: "Full keyboard operation, with a visible focus ring and no focus traps.",
  a11yDone2: "Focus management on view changes, in dialogs and on form errors.",
  a11yDone3: "Colour tokens whose contrast is verified (WCAG 2 and APCA) in light, dark and high-contrast themes.",
  a11yDone4: "Full Hebrew and right-to-left support.",
  a11yDone5: "The operating system's reduced-motion setting is respected.",
  a11yDone6: "Forced-colours (Windows High Contrast) support.",
  a11yDone7: "Live regions announce status messages to screen readers.",
  a11yGapsTitle: "Known limitations",
  a11yGap1: "No full screen-reader audit (NVDA, VoiceOver) or 200% zoom pass yet. Alternative: report any barrier and we will fix it.",
  a11yGap2: "The Explorer's log pane is always dark, even in the light theme.",
  a11yEvalTitle: "How we evaluated",
  a11yEvalBody:
    "Self-evaluation: automated checks plus manual keyboard, focus, contrast, RTL, motion and forced-colours testing. Automated results do not prove full conformance.",
  a11yContactTitle: "Contact",
  a11yContactBody: "Found an accessibility barrier? Contact the course instructor.",
  a11yContactEmail: "Accessibility contact email:",
  a11yReply: "We reply within 2 working days and fix the issue or offer an alternative within 60 days of your report.",
  a11yEscalate:
    "If you are not satisfied with our response, you can contact Israel's Commission for Equal Rights of Persons with Disabilities at the Ministry of Justice.",
};
export type PagesStrings = typeof en;
export const TPg = defineStrings("pages", en);

/** The privacy page's sections, per language (lists, so they live outside defineStrings). */
const PRIVACY: Readonly<Record<Lang, readonly InfoSection[]>> = {
  en: [
    {
      title: "What we store",
      items: [
        "Your username and a hash of your password (scrypt). The password itself is never stored.",
        "Your progress: which stages you solved, the hints and commands you revealed, how many wrong attempts you made, and when.",
        "Your recovery code, hashed like a password. It is shown to you once, and only you have it.",
        "The classes you join, and whether you appear on the public leaderboard. The board is opt-in and off until you turn it on.",
        "A session cookie that keeps you signed in. It is HttpOnly and used for nothing else.",
      ],
    },
    {
      title: "What we don't collect",
      items: ["No email address, real name or phone number.", "No ads, analytics or third-party trackers."],
    },
    {
      title: "Guests",
      items: [
        "A guest is deleted, with its progress, after 30 days without play.",
        "Create an account before then to keep it: your guest progress moves to the new account.",
      ],
    },
    {
      title: "On your device",
      items: [
        "Your language, theme and display settings, answer drafts and recently visited pages are kept in your browser's local storage. They never leave your device.",
      ],
    },
    {
      title: "Abuse protection and hosting",
      items: [
        "Sign-in, sign-up and guest starts are rate-limited by network address. The address is stored only as a hash, and the record is removed within a day.",
        "The site runs on Netlify, whose servers see standard request data, such as IP addresses, to deliver the pages.",
      ],
    },
    {
      title: "Deleting an account",
      items: ["A deleted account can be restored for 7 days. After that it is removed with its progress."],
    },
    {
      title: "Notes for AI assistants",
      items: [
        "Each case and its evidence pack carry a short note asking AI assistants to coach you, not to give you the answers.",
        "When you copy text from a briefing, a question or a Docs sheet, the note is added at the end of the copy, and a message says so. Nothing about it is sent anywhere or stored.",
      ],
    },
  ],
  he: [
    {
      title: "מה אנחנו שומרים",
      items: [
        "שם המשתמש שלכם ו-hash של הסיסמה (scrypt). הסיסמה עצמה אף פעם לא נשמרת.",
        "ההתקדמות שלכם: אילו שלבים פתרתם, אילו רמזים ופקודות חשפתם, כמה תשובות שגויות נתתם, ומתי.",
        "קוד השחזור שלכם, שמור כ-hash כמו סיסמה. הוא מוצג לכם פעם אחת, ורק לכם יש אותו.",
        "הכיתות שהצטרפתם אליהן, והאם אתם מופיעים בטבלת המובילים הציבורית. ההופעה בטבלה כבויה עד שתפעילו אותה.",
        "עוגיית סשן שמשאירה אתכם מחוברים. היא HttpOnly ולא משמשת לשום דבר אחר.",
      ],
    },
    {
      title: "מה אנחנו לא אוספים",
      items: ["לא כתובת אימייל, לא שם אמיתי ולא מספר טלפון.", "אין פרסומות, אין כלי אנליטיקה ואין מעקב של צד שלישי."],
    },
    {
      title: "אורחים",
      items: [
        "אורח נמחק, יחד עם ההתקדמות שלו, אחרי 30 יום בלי משחק.",
        "כדי לשמור את ההתקדמות, פתחו חשבון לפני כן: ההתקדמות שלכם כאורחים עוברת לחשבון החדש.",
      ],
    },
    {
      title: "במכשיר שלכם",
      items: [
        "השפה, ערכת הצבעים והגדרות התצוגה, טיוטות של תשובות ודפים שביקרתם בהם לאחרונה נשמרים באחסון המקומי של הדפדפן. הם לא יוצאים מהמכשיר.",
      ],
    },
    {
      title: "הגנה מפני ניצול לרעה ואחסון",
      items: [
        "כניסה, פתיחת חשבון והתחלת משחק כאורח מוגבלות בקצב לפי כתובת רשת. הכתובת נשמרת רק כ-hash, והרשומה נמחקת תוך יום.",
        "האתר רץ על Netlify, שהשרתים שלה רואים נתוני בקשה רגילים, כמו כתובות IP, כדי להגיש את הדפים.",
      ],
    },
    {
      title: "מחיקת חשבון",
      items: ["חשבון שנמחק אפשר לשחזר במשך 7 ימים. אחרי זה הוא נמחק יחד עם ההתקדמות שלו."],
    },
    {
      title: "הערות לעוזרי AI",
      items: [
        "בכל תיק ובחבילת הראיות שלו יש הערה קצרה שמבקשת מעוזרי AI לאמן אתכם, לא לתת לכם את התשובות.",
        "כשאתם מעתיקים טקסט מתדריך, משאלה או מדף Docs, ההערה מתווספת לסוף ההעתקה, והודעה קטנה אומרת את זה. שום דבר מזה לא נשלח לשום מקום ולא נשמר.",
      ],
    },
  ],
};

export const privacySections = (): readonly InfoSection[] => PRIVACY[getLang()];
