// The Hebrew tables of the strings only lazy pages use (#244): the case: caseTable, its tools, authoring and the console.
import { he as author } from "./author";
import { he as caseTable } from "./case";
import { he as owner } from "./owner";
import { he as present } from "./present";
import { he as review } from "./review";
import { he as tools } from "./tools";

export const tables: Readonly<Record<string, unknown>> = { author, case: caseTable, owner, present, review, tools };
