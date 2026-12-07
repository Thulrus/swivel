/** Geometry primitives shared by the whole pipeline. All units are millimetres. */

export interface Point {
  x: number;
  y: number;
}

/** An open or closed run of straight segments. Curves are flattened before they get here. */
export interface Polyline {
  points: Point[];
  closed: boolean;
}

/** A path the user may choose to cut, carrying where it came from. */
export interface CutPath extends Polyline {
  id: string;
  /** Stroke color from the source SVG, used for "select by color". */
  color?: string;
  /** Source SVG layer/group label, used for "select by layer". */
  layer?: string;
  /** Whether this path is included in the cut. */
  enabled: boolean;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function boundsOf(polylines: readonly Polyline[]): Bounds | null {
  let b: Bounds | null = null;
  for (const pl of polylines) {
    for (const p of pl.points) {
      if (!b) b = { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y };
      else {
        b.minX = Math.min(b.minX, p.x);
        b.minY = Math.min(b.minY, p.y);
        b.maxX = Math.max(b.maxX, p.x);
        b.maxY = Math.max(b.maxY, p.y);
      }
    }
  }
  return b;
}

export class NotImplementedError extends Error {
  constructor(feature: string) {
    super(`${feature} is not implemented yet`);
    this.name = "NotImplementedError";
  }
}
