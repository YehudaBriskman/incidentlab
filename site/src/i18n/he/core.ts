// The Hebrew tables of the strings every page uses (#244): one chunk, loaded before the first render in Hebrew.
import { he as account } from "./account";
import { he as ai } from "./ai";
import { he as board } from "./board";
import { he as challenges } from "./challenges";
import { he as classTools } from "./class-tools";
import { he as classes } from "./classes";
import { he as errors } from "./errors";
import { he as eventRun } from "./event-run";
import { he as game } from "./game";
import { he as guest } from "./guest";
import { he as home } from "./home";
import { he as landing } from "./landing";
import { he as notices } from "./notices";
import { he as onboard } from "./onboard";
import { he as overlay } from "./overlay";
import { he as pages } from "./pages";
import { he as play } from "./play";
import { he as present } from "./present";
import { he as player } from "./player";
import { he as settings } from "./settings";
import { he as shell } from "./shell";
import { he as stats } from "./stats";

export const tables: Readonly<Record<string, unknown>> = { account, ai, board, challenges, "class-tools": classTools, classes, errors, "event-run": eventRun, game, guest, home, landing, notices, onboard, overlay, pages, play, player, present, settings, shell, stats };
