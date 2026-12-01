// A console rank: the number, or "—" read as "Unranked" for an account with no solved stage (#238).
import { TO } from "../../i18n/strings-onboard";
import { h } from "../../lib/dom";
import { fmtInt } from "./format";

export const rankCell = (rank: number | null): Node | string =>
  rank === null ? h("span", {}, h("span", { "aria-hidden": "true" }, "—"), h("span", { class: "visually-hidden" }, TO().unranked)) : fmtInt(rank);
