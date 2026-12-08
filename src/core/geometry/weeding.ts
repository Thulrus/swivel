/**
 * Weeding helpers.
 *
 *  - Weed border: a rectangle around the job, so the excess vinyl peels away as one piece.
 *  - Weed lines: straight cuts through the waste (or, inverted, through the design
 *    pieces) so large areas peel away in manageable chunks instead of one big sheet.
 */

import { containment } from "./ordering";
import { bboxOf, pointInPolygon, signedArea } from "./polygon";
import { boundsOf, type Bounds, type Point, type Polyline } from "./types";

/** Rectangle around everything, `marginMm` out, clamped to the cutting area if given. */
export function weedBorder(
  paths: readonly Polyline[],
  marginMm: number,
  area?: { width: number; height: number },
): Polyline | null {
  const b = boundsOf(paths);
  if (!b) return null;
  let x0 = b.minX - marginMm;
  let y0 = b.minY - marginMm;
  let x1 = b.maxX + marginMm;
  let y1 = b.maxY + marginMm;
  if (area) {
    x0 = Math.max(0, x0);
    y0 = Math.max(0, y0);
    x1 = Math.min(area.width, x1);
    y1 = Math.min(area.height, y1);
  }
  return { closed: true, points: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }] };
}

export type WeedPieceSize = "small" | "medium" | "large";

/** Target piece size (grid pitch) for each choice, mm. */
export const WEED_PIECE_MM: Record<WeedPieceSize, number> = { small: 25, medium: 50, large: 100 };

export interface WeedLineOptions {
  /** Target piece size, mm. A region is only split if it's at least ~1.5× this. */
  spacingMm: number;
  /**
   * "background": split the waste: the area around the design (inside `frame`)
   * and holes in it. "design": split the design shapes themselves instead.
   */
  target: "background" | "design";
  /** The weed border rectangle. Required to split the background around the design. */
  frame?: Bounds | null;
  /**
   * Skip cuts shorter than this, mm. Crossing a narrow strip (like the margin
   * inside the weed border) makes fiddly slivers and doesn't help. Default: 15% of the piece size.
   */
  minLengthMm?: number;
}

/**
 * Straight cuts that divide each target region into roughly `spacingMm`-sized pieces.
 *
 * Regions follow the even-odd rule: a closed path at even nesting depth (0, 2, …)
 * encloses design, one at odd depth encloses a hole (waste), and everything
 * outside all paths is waste. Each region gets its own evenly spaced grid, sized
 * to its bounding box, and every grid line is clipped to the region, so cuts end
 * exactly on the design's edges and never cross into the part being kept.
 */
export function weedLines(paths: readonly Polyline[], opts: WeedLineOptions): Polyline[] {
  const closed = paths.filter((p) => p.closed && p.points.length >= 3);
  const boxes = closed.map((p) => bboxOf(p.points));
  const areas = closed.map((p) => Math.abs(signedArea(p.points)));
  const { depth } = containment(closed);
  const minLen = opts.minLengthMm ?? Math.max(1.5, 0.15 * opts.spacingMm);
  const spacing = Math.max(opts.spacingMm, 1);

  /** The innermost closed path containing p (the region p is in), or -1 for outside all of them. */
  const owner = (p: Point): number => {
    let best = -1;
    for (let i = 0; i < closed.length; i++) {
      const b = boxes[i]!;
      if (p.x < b.minX || p.x > b.maxX || p.y < b.minY || p.y > b.maxY) continue;
      if ((best === -1 || areas[i]! < areas[best]!) && pointInPolygon(p, closed[i]!.points)) best = i;
    }
    return best;
  };

  const faces: { owner: number; box: Bounds }[] = [];
  if (opts.target === "background") {
    if (opts.frame) faces.push({ owner: -1, box: opts.frame });
    closed.forEach((_, i) => depth[i]! % 2 === 1 && faces.push({ owner: i, box: boxes[i]! }));
  } else {
    closed.forEach((_, i) => depth[i]! % 2 === 0 && faces.push({ owner: i, box: boxes[i]! }));
  }

  const out: Polyline[] = [];
  for (const face of faces) {
    for (const axis of ["x", "y"] as const) {
      // axis "x": vertical lines at fixed x, running along y. "y": horizontal lines.
      const along = axis === "x" ? "y" : "x";
      const lo = face.box[axis === "x" ? "minX" : "minY"];
      const hi = face.box[axis === "x" ? "maxX" : "maxY"];
      const n = Math.round((hi - lo) / spacing);
      for (let k = 1; k < n; k++) {
        const c = lo + ((hi - lo) * k) / n;
        const lineLo = face.box[along === "x" ? "minX" : "minY"];
        const lineHi = face.box[along === "x" ? "maxX" : "maxY"];
        // Where this line crosses any closed path (half-open rule, like pointInPolygon).
        const ts: number[] = [lineLo, lineHi];
        for (const pl of closed) {
          const pts = pl.points;
          for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
            const a = pts[j]!;
            const b = pts[i]!;
            if (a[axis] > c !== b[axis] > c) ts.push(a[along] + ((b[along] - a[along]) * (c - a[axis])) / (b[axis] - a[axis]));
          }
        }
        ts.sort((p, q) => p - q);
        const at = (t: number): Point => (axis === "x" ? { x: c, y: t } : { x: t, y: c });
        for (let i = 1; i < ts.length; i++) {
          const t0 = Math.max(ts[i - 1]!, lineLo);
          const t1 = Math.min(ts[i]!, lineHi);
          if (t1 - t0 < minLen) continue;
          if (owner(at((t0 + t1) / 2)) !== face.owner) continue;
          out.push({ closed: false, points: [at(t0), at(t1)] });
        }
      }
    }
  }
  return out;
}
