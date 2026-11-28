// A QR code as inline SVG (#230), drawn in the page from lib/qr.ts: no image service, no external script. Dark
// modules on a light tile in every theme (scanners expect dark on light; DESIGN.md deviation D7), with a 4-module
// quiet zone. The SVG is an image with a name (`role="img"` + `aria-label`); the link it encodes is always shown
// as text beside it, so nothing is only in the picture.
import { encodeQr, qrPath } from "../lib/qr";

const SVG_NS = "http://www.w3.org/2000/svg";
const QUIET = 4;

export function qrCode(text: string, label: string, className = "qr-code"): SVGSVGElement {
  const code = encodeQr(text, { ecl: "M" });
  const dim = code.size + QUIET * 2;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", className);
  svg.setAttribute("viewBox", `0 0 ${dim} ${dim}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", label);
  svg.setAttribute("shape-rendering", "crispEdges");
  svg.setAttribute("focusable", "false");
  const paper = document.createElementNS(SVG_NS, "rect");
  paper.setAttribute("class", "qr-paper");
  paper.setAttribute("width", String(dim));
  paper.setAttribute("height", String(dim));
  const ink = document.createElementNS(SVG_NS, "path");
  ink.setAttribute("class", "qr-ink");
  ink.setAttribute("d", qrPath(code, QUIET));
  svg.append(paper, ink);
  return svg;
}
