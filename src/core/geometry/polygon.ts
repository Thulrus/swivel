/** Small polygon / polyline utilities. All units mm. */

import type { Bounds, Point, Polyline } from "./types";

export function bboxOf(pts: readonly Point[]): Bounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

export function bboxArea(b: Bounds): number {
  return Math.max(0, b.maxX - b.minX) * Math.max(0, b.maxY - b.minY);
}

/** `inner` lies within `outer` (inclusive, with tolerance). */
export function bboxContains(outer: Bounds, inner: Bounds, eps = 1e-6): boolean {
  return inner.minX >= outer.minX - eps && inner.minY >= outer.minY - eps && inner.maxX <= outer.maxX + eps && inner.maxY <= outer.maxY + eps;
}

/** Distance from a point to a bounding box (0 if inside). */
export function bboxDistance(b: Bounds, p: Point): number {
  const dx = Math.max(b.minX - p.x, 0, p.x - b.maxX);
  const dy = Math.max(b.minY - p.y, 0, p.y - b.maxY);
  return Math.hypot(dx, dy);
}

/** Shoelace area; positive for clockwise in a y-down coordinate system. */
export function signedArea(pts: readonly Point[]): number {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j]!.x * pts[i]!.y - pts[i]!.x * pts[j]!.y);
  return a / 2;
}

/** Even-odd ray casting. */
export function pointInPolygon(p: Point, poly: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Total length, including the closing segment for closed polylines. */
export function polylineLength(pl: Polyline): number {
  let len = 0;
  const pts = pl.points;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
  if (pl.closed && pts.length > 1) len += Math.hypot(pts[0]!.x - pts[pts.length - 1]!.x, pts[0]!.y - pts[pts.length - 1]!.y);
  return len;
}

/**
 * Walk a *closed* polyline (as a loop starting at points[0]) and return the
 * points between arc lengths s0 and s1 (s1 may exceed one lap, up to two).
 * Endpoints are interpolated; intermediate vertices are kept.
 */
export function extractLoop(pts: readonly Point[], s0: number, s1: number): Point[] {
  const n = pts.length;
  const out: Point[] = [];
  let acc = 0;
  // Walk up to two laps.
  for (let k = 0; k < 2 * n; k++) {
    const a = pts[k % n]!;
    const b = pts[(k + 1) % n]!;
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    const segStart = acc;
    const segEnd = acc + seg;
    if (seg > 0 && segEnd >= s0 && segStart <= s1) {
      const lerp = (s: number) => {
        const t = (s - segStart) / seg;
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      };
      if (!out.length) out.push(s0 <= segStart ? a : lerp(s0));
      if (s1 <= segEnd) {
        out.push(lerp(s1));
        return out;
      }
      out.push(b);
    }
    acc = segEnd;
  }
  return out;
}
