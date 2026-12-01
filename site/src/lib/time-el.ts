// A relative time as <time>: the machine value in `datetime`, the absolute one in `title` (#238).
import { getLang } from "../i18n/i18n";
import { h } from "./dom";
import { formatRelative } from "./time";

export function timeEl(at: number, absolute: string, now = Date.now()): HTMLElement {
  return h("time", { datetime: new Date(at).toISOString(), title: absolute }, formatRelative(at, now, getLang()));
}
