import { defineStrings, formatNumber as num } from "./i18n";
import { plural, type PluralForms } from "../lib/plural";

const pl = (n: number, forms: PluralForms, shown?: string): string => plural("en", n, forms, shown);

// Strings for the home dashboard (views/home.ts): the "Continue" and "Today's case" cards and the cases table.
// Case titles, file paths and user names are never concatenated in here: the view puts them in their own <bdi>.

const en = {
  pageHeading: "Home",
  casesHeading: "Cases",
  casesPageTitle: "Cases · IncidentLab",
  casesIntro: "Every released case: search, filter and sort.",
  browseAll: "Browse all cases",
  introLabel: "About IncidentLab",

  // Continue card
  continueTitle: "Continue",
  inProgress: "In progress",
  recent: "Recently visited",
  recentNone: "Nothing here yet. Cases, toolboxes and Explorer files you open show up here.",
  upNext: "Up next",
  upNextKind: "Not started",
  placeToolbox: "Toolbox",
  placeExplorer: "Explorer",
  placeCase: "Case",
  stageCount: (done: number, total: number): string => `${num(done)}/${num(total)}`,
  stagesDone: (done: number, total: number): string => `${num(done)} of ${num(total)} stages done`,
  howTitle: "How it works",

  // Today card
  todayTitle: "Today's case",
  todayNone: "No case is scheduled for today. Pick any case below.",
  todayError: "Couldn't load today's case.",
  casesError: "Couldn't load the cases.",
  start: "Start",
  resume: "Resume",

  // cases table
  casesTitle: "Cases",
  search: "Search cases",
  searchPlaceholder: "Search…",
  filter: "Filter",
  filterTitle: "Filter cases",
  filterCount: (n: number): string => `(${num(n)})`,
  filterActive: (n: number): string => pl(n, { one: `# filter on`, other: `# filters on` }),
  sort: "Sort",
  sortDefault: "Recommended",
  sortTitle: "Title, A to Z",
  sortEasy: "Easiest first",
  sortHard: "Hardest first",
  sortShort: "Shortest first",
  sortScore: "Highest score first",
  colCase: "Case",
  colDifficulty: "Difficulty",
  colMinutes: "Est. time",
  colStages: "Stages",
  colStatus: "Status",
  colScore: "Score",
  colTags: "Topics",
  loadingCases: "Loading cases…",
  retry: "Try again",
  noData: "No data",
  statsError: "Couldn't load your progress. Statuses and scores may be missing.",
  shown: (n: number, total: number): string => `${num(n)} of ${num(total)} cases`,
};
export type HomeStrings = typeof en;
export const TH = defineStrings("home", en);
