/**
 * SVG → CutPath[] in millimetres.
 *
 * - Resolves document units from width/height and viewBox (mm, cm, in, pt, pc, px).
 *   Unitless px use `fallbackDpi` (96 is the CSS standard; old Illustrator files assume 72).
 * - Walks the tree with accumulated transforms; expands <use>; skips <defs>, hidden
 *   elements (display:none, visibility:hidden), clip paths, masks and similar.
 * - Converts rect/circle/ellipse/line/polyline/polygon to path data, then flattens.
 * - Records each path's color (stroke, else fill) and layer for selection.
 * - Each subpath becomes its own CutPath: that is the unit you cut or skip.
 *
 * Uses the browser's DOMParser (in tests, happy-dom provides it).
 */

import { pathDataToPolylines, PathScanner } from "./pathData";
import { IDENTITY, multiply, parseTransform, scale, translate, type Matrix } from "./transform";
import type { CutPath } from "./types";

export interface SvgImportOptions {
  /** Max deviation when flattening curves, mm. */
  toleranceMm?: number;
  /** DPI to assume for px / unitless sizes (Inkscape & CSS: 96, legacy Illustrator: 72). */
  fallbackDpi?: number;
  /** Prefix for generated path ids. */
  idPrefix?: string;
}

export interface SvgImportResult {
  paths: CutPath[];
  /** Document page size in mm, if it could be determined. */
  pageWidthMm: number | null;
  pageHeightMm: number | null;
  /** DPI used for px / unitless lengths. */
  dpi: number;
  /** Tool that wrote the file, if recognisable. */
  generator: "illustrator" | "inkscape" | null;
  warnings: string[];
}

/** Recognise the authoring tool, which decides what a "px" means. */
export function detectGenerator(svgText: string): SvgImportResult["generator"] {
  const head = svgText.slice(0, 2000);
  if (/Adobe Illustrator/i.test(head)) return "illustrator";
  if (/inkscape/i.test(head)) return "inkscape";
  return null;
}

const SKIP = new Set([
  "defs", "symbol", "clipPath", "mask", "marker", "pattern", "linearGradient", "radialGradient",
  "filter", "title", "desc", "metadata", "style", "script", "foreignObject",
]);
const SHAPES = new Set(["path", "rect", "circle", "ellipse", "line", "polyline", "polygon"]);
const INHERITED = ["stroke", "fill", "display", "visibility"] as const;
type Style = Partial<Record<(typeof INHERITED)[number], string>>;

const XLINK = "http://www.w3.org/1999/xlink";

/** Convert a CSS length to mm. Returns null for percentages or garbage. */
export function lengthToMm(value: string | null, dpi: number): number | null {
  if (!value) return null;
  const m = /^\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)\s*([a-z%]*)\s*$/i.exec(value);
  if (!m) return null;
  const n = Number(m[1]);
  switch (m[2]!.toLowerCase()) {
    case "mm":
      return n;
    case "cm":
      return n * 10;
    case "in":
      return n * 25.4;
    case "pt":
      return (n * 25.4) / 72;
    case "pc":
      return (n * 25.4) / 6;
    case "":
    case "px":
      return (n * 25.4) / dpi;
    default:
      return null; // %, em, ex: not meaningful for a page size
  }
}

function num(el: Element, name: string, fallback = 0): number {
  const v = el.getAttribute(name);
  if (v === null) return fallback;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
}

/** Parse a style="a:b; c:d" attribute. */
function parseStyleAttr(s: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!s) return out;
  for (const decl of s.split(";")) {
    const i = decl.indexOf(":");
    if (i > 0) out[decl.slice(0, i).trim().toLowerCase()] = decl.slice(i + 1).trim();
  }
  return out;
}

/** Very small CSS reader: `.cls { ... }` and `#id { ... }` rules (what Illustrator emits). */
function parseStyleSheets(doc: Document): Map<string, Record<string, string>> {
  const rules = new Map<string, Record<string, string>>();
  for (const st of Array.from(doc.getElementsByTagName("style"))) {
    const css = (st.textContent ?? "").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const decls = parseStyleAttr(m[2]!);
      for (const sel of m[1]!.split(",")) {
        const key = sel.trim();
        if (/^[.#][\w-]+$/.test(key)) rules.set(key, { ...rules.get(key), ...decls });
      }
    }
  }
  return rules;
}

function shapeToPathData(el: Element): string | null {
  const tag = el.localName;
  switch (tag) {
    case "path":
      return el.getAttribute("d");
    case "rect": {
      const x = num(el, "x");
      const y = num(el, "y");
      const w = num(el, "width");
      const h = num(el, "height");
      if (w <= 0 || h <= 0) return null;
      let rx = el.hasAttribute("rx") ? num(el, "rx") : NaN;
      let ry = el.hasAttribute("ry") ? num(el, "ry") : NaN;
      if (Number.isNaN(rx)) rx = Number.isNaN(ry) ? 0 : ry;
      if (Number.isNaN(ry)) ry = rx;
      rx = Math.min(Math.max(rx, 0), w / 2);
      ry = Math.min(Math.max(ry, 0), h / 2);
      if (rx === 0 || ry === 0) return `M${x},${y}H${x + w}V${y + h}H${x}Z`;
      return (
        `M${x + rx},${y}H${x + w - rx}A${rx},${ry} 0 0 1 ${x + w},${y + ry}` +
        `V${y + h - ry}A${rx},${ry} 0 0 1 ${x + w - rx},${y + h}` +
        `H${x + rx}A${rx},${ry} 0 0 1 ${x},${y + h - ry}` +
        `V${y + ry}A${rx},${ry} 0 0 1 ${x + rx},${y}Z`
      );
    }
    case "circle":
    case "ellipse": {
      const cx = num(el, "cx");
      const cy = num(el, "cy");
      const rx = tag === "circle" ? num(el, "r") : num(el, "rx");
      const ry = tag === "circle" ? rx : num(el, "ry");
      if (rx <= 0 || ry <= 0) return null;
      return `M${cx - rx},${cy}A${rx},${ry} 0 1 0 ${cx + rx},${cy}A${rx},${ry} 0 1 0 ${cx - rx},${cy}Z`;
    }
    case "line":
      return `M${num(el, "x1")},${num(el, "y1")}L${num(el, "x2")},${num(el, "y2")}`;
    case "polyline":
    case "polygon": {
      const sc = new PathScanner(el.getAttribute("points") ?? "");
      const pts: string[] = [];
      while (sc.hasNumber()) pts.push(`${sc.readNumber()},${sc.readNumber()}`);
      if (pts.length < 2) return null;
      return `M${pts.join("L")}${tag === "polygon" ? "Z" : ""}`;
    }
  }
  return null;
}

/** Matrix for a viewBox inside a viewport (preserveAspectRatio supported, slice treated as meet). */
function viewBoxMatrix(vb: number[], vpW: number, vpH: number, par: string | null): Matrix {
  const [vx, vy, vw, vh] = vb as [number, number, number, number];
  let sx = vpW / vw;
  let sy = vpH / vh;
  const [align = "xMidYMid", mode = "meet"] = (par ?? "").trim().split(/\s+/);
  if (align !== "none") {
    const s = mode === "slice" ? Math.max(sx, sy) : Math.min(sx, sy);
    sx = sy = s;
  }
  let tx = -vx * sx;
  let ty = -vy * sy;
  if (align !== "none") {
    const extraX = vpW - vw * sx;
    const extraY = vpH - vh * sy;
    if (align.includes("xMid")) tx += extraX / 2;
    if (align.includes("xMax")) tx += extraX;
    if (align.includes("YMid")) ty += extraY / 2;
    if (align.includes("YMax")) ty += extraY;
  }
  return [sx, 0, 0, sy, tx, ty];
}

function parseViewBox(el: Element): number[] | null {
  const raw = el.getAttribute("viewBox");
  if (!raw) return null;
  const parts = raw.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n)) || parts[2]! <= 0 || parts[3]! <= 0) return null;
  return parts;
}

export function importSvg(svgText: string, opts: SvgImportOptions = {}): SvgImportResult {
  const tol = opts.toleranceMm ?? 0.02;
  const generator = detectGenerator(svgText);
  // Illustrator's "px" are points (72 per inch); everyone else follows CSS (96).
  const dpi = opts.fallbackDpi ?? (generator === "illustrator" ? 72 : 96);
  const prefix = opts.idPrefix ?? "p";
  const warnings = new Set<string>();

  const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
  const root = doc.documentElement;
  if (!root || root.localName !== "svg" || doc.getElementsByTagName("parsererror").length) {
    throw new Error("This file is not a valid SVG document.");
  }
  const sheets = parseStyleSheets(doc);

  // ---- root units: user units → mm ----
  const vb = parseViewBox(root);
  const pxToMm = 25.4 / dpi;
  let pageW = lengthToMm(root.getAttribute("width"), dpi);
  let pageH = lengthToMm(root.getAttribute("height"), dpi);
  let rootM: Matrix;
  if (vb) {
    pageW ??= vb[2]! * pxToMm;
    pageH ??= vb[3]! * pxToMm;
    rootM = viewBoxMatrix(vb, pageW, pageH, root.getAttribute("preserveAspectRatio"));
  } else {
    rootM = scale(pxToMm);
  }

  const paths: CutPath[] = [];
  let counter = 0;

  const styleOf = (el: Element, parent: Style): Style => {
    const s: Style = { ...parent };
    const fromSheets: Record<string, string> = {};
    for (const cls of (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)) {
      Object.assign(fromSheets, sheets.get(`.${cls}`));
    }
    const id = el.getAttribute("id");
    if (id) Object.assign(fromSheets, sheets.get(`#${id}`));
    const inline = parseStyleAttr(el.getAttribute("style"));
    for (const k of INHERITED) {
      // Precedence: inline style > stylesheet > presentation attribute > inherited.
      const v = inline[k] ?? fromSheets[k] ?? el.getAttribute(k) ?? undefined;
      if (v !== undefined && v !== "inherit") s[k] = v;
    }
    return s;
  };

  const findById = (id: string): Element | null =>
    doc.getElementById(id) ?? doc.querySelector(`[id="${id.replace(/["\\]/g, "\\$&")}"]`);

  const walk = (el: Element, ctm: Matrix, parentStyle: Style, layer: string | undefined, depth: number) => {
    if (depth > 64) {
      warnings.add("SVG nesting too deep (or a <use> loop); some content was skipped.");
      return;
    }
    const tag = el.localName;
    if (SKIP.has(tag)) return;

    const style = styleOf(el, parentStyle);
    if (style.display === "none") return;

    let m = multiply(ctm, parseTransform(el.getAttribute("transform")));

    if (tag === "text") {
      warnings.add("Text isn't converted yet. Convert text to paths in your editor first (Inkscape: Path → Object to Path).");
      return;
    }
    if (tag === "image") {
      warnings.add("Embedded bitmap images are ignored; only vector shapes are cut.");
      return;
    }

    if (tag === "use") {
      const href = el.getAttribute("href") ?? el.getAttributeNS(XLINK, "href") ?? "";
      const target = href.startsWith("#") ? findById(href.slice(1)) : null;
      if (!target) {
        if (href) warnings.add(`A <use> element points to "${href}", which wasn't found.`);
        return;
      }
      m = multiply(m, translate(num(el, "x"), num(el, "y")));
      // A <symbol> target behaves like a group (its own viewBox is rare in cut files).
      const children = target.localName === "symbol" ? Array.from(target.children) : [target];
      for (const c of children) walk(c, m, style, layer, depth + 1);
      return;
    }

    if (tag === "svg" && el !== root) {
      m = multiply(m, translate(num(el, "x"), num(el, "y")));
      const nvb = parseViewBox(el);
      const w = num(el, "width", nvb?.[2] ?? 0);
      const h = num(el, "height", nvb?.[3] ?? 0);
      if (nvb && w > 0 && h > 0) m = multiply(m, viewBoxMatrix(nvb, w, h, el.getAttribute("preserveAspectRatio")));
    }

    if (tag === "g" && el.getAttribute("inkscape:groupmode") === "layer") {
      layer = el.getAttribute("inkscape:label") ?? el.getAttribute("id") ?? layer;
    }

    if (SHAPES.has(tag)) {
      if (style.visibility === "hidden" || style.visibility === "collapse") return;
      const d = shapeToPathData(el);
      if (!d) return;
      let polylines;
      try {
        polylines = pathDataToPolylines(d, m, tol);
      } catch (e) {
        warnings.add(`Skipped a malformed <${tag}>: ${e instanceof Error ? e.message : e}`);
        return;
      }
      const color = pickColor(style);
      for (const pl of polylines) {
        paths.push({ ...pl, id: `${prefix}${++counter}`, color, layer, enabled: true });
      }
      return;
    }

    for (const child of Array.from(el.children)) walk(child, m, style, layer, depth + 1);
  };

  walk(root, multiply(IDENTITY, rootM), {}, undefined, 0);

  if (!paths.length) warnings.add("No cuttable shapes were found in this SVG.");
  return { paths, pageWidthMm: pageW, pageHeightMm: pageH, dpi, generator, warnings: [...warnings] };
}

function pickColor(style: Style): string {
  const usable = (v?: string) => v && v !== "none" && v !== "transparent" && !v.startsWith("url(");
  const c = usable(style.stroke) ? style.stroke! : usable(style.fill) ? style.fill! : "#000000";
  return normalizeColor(c);
}

/** Normalise colors so "#F00", "#ff0000" and "red" group together where we can. */
export function normalizeColor(c: string): string {
  const s = c.trim().toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(s);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  const rgb = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/.exec(s);
  if (rgb) return `#${[rgb[1], rgb[2], rgb[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`;
  const named: Record<string, string> = { black: "#000000", white: "#ffffff", red: "#ff0000", lime: "#00ff00", blue: "#0000ff", green: "#008000" };
  return named[s] ?? s;
}
