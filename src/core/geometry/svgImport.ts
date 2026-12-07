/**
 * SVG → CutPath[] (mm).
 *
 * Plan:
 *  - Resolve document units (width/height + viewBox; px = 1/96 in, pt, mm, cm, in).
 *  - Walk the tree with accumulated transforms; expand <use>; skip <defs>, hidden elements.
 *  - Convert rect/circle/ellipse/line/polyline/polygon/path to path data.
 *  - Flatten Béziers and arcs adaptively to a chord tolerance (default 0.02 mm).
 *  - Keep stroke color and inkscape:label/group id for selection by color or layer.
 *
 * Likely implementation: Paper.js `importSVG` + `flatten`, or a small custom
 * parser if we want to avoid the dependency in the core.
 */

import { NotImplementedError, type CutPath } from "./types";

export interface SvgImportOptions {
  /** Max deviation when flattening curves, mm. */
  toleranceMm?: number;
  /** DPI to assume for unitless SVGs (Inkscape: 96, Illustrator legacy: 72). */
  fallbackDpi?: number;
}

export function importSvg(_svgText: string, _opts: SvgImportOptions = {}): CutPath[] {
  throw new NotImplementedError("SVG import");
}
