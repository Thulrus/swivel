/**
 * Path ordering and direction.
 *
 *  - **Inside first:** a path is only cut after every path it contains, so
 *    holes and details are finished before the piece around them is freed.
 *  - **Short travel:** within that constraint, greedy nearest-neighbour from
 *    the current head position. Closed paths start at their nearest vertex;
 *    open paths may be reversed.
 */

import { bboxArea, bboxContains, bboxDistance, bboxOf, pointInPolygon, signedArea } from "./polygon";
import type { Bounds, Point, Polyline } from "./types";

export interface Containment {
  /** containers[i]: indices of the closed paths that contain path i. */
  containers: number[][];
  /** Nesting depth: 0 = not inside anything. */
  depth: number[];
}

function samplePoints(pts: readonly Point[]): Point[] {
  if (pts.length <= 3) return [...pts];
  return [pts[0]!, pts[Math.floor(pts.length / 3)]!, pts[Math.floor((2 * pts.length) / 3)]!];
}

/** Which closed paths contain which. A strict "larger area" rule keeps duplicates from containing each other. */
export function containment(paths: readonly Polyline[]): Containment {
  const n = paths.length;
  const boxes = paths.map((p) => bboxOf(p.points));
  const sizes = paths.map((p, i) => (p.closed ? Math.abs(signedArea(p.points)) : bboxArea(boxes[i]!)));
  const containers: number[][] = paths.map(() => []);
  for (let j = 0; j < n; j++) {
    const outer = paths[j]!;
    if (!outer.closed || outer.points.length < 3) continue;
    for (let i = 0; i < n; i++) {
      if (i === j || sizes[i]! >= sizes[j]!) continue;
      if (!bboxContains(boxes[j]!, boxes[i]!)) continue;
      if (samplePoints(paths[i]!.points).every((p) => pointInPolygon(p, outer.points))) containers[i]!.push(j);
    }
  }
  return { containers, depth: containers.map((c) => c.length) };
}

export interface OrderOptions {
  /** Where the head starts (mm). Default: origin. */
  start?: Point;
  /** How many nearest-by-bbox candidates get an exact distance check. */
  candidates?: number;
}

/** Re-order (and re-start / reverse) paths. Returns new objects; extra fields (ids, colors) are kept. */
export function orderPaths<T extends Polyline>(paths: readonly T[], opts: OrderOptions = {}): T[] {
  const n = paths.length;
  if (n === 0) return [];
  const k = opts.candidates ?? 8;
  const { containers } = containment(paths);
  const boxes: Bounds[] = paths.map((p) => bboxOf(p.points));

  // waiting[j] = number of not-yet-cut paths inside j.
  const waiting = new Array<number>(n).fill(0);
  for (const cs of containers) for (const j of cs) waiting[j]!++;

  const done = new Array<boolean>(n).fill(false);
  const out: T[] = [];
  let cur: Point = opts.start ?? { x: 0, y: 0 };

  for (let step = 0; step < n; step++) {
    // Cheap pass: the k available paths with the nearest bounding boxes.
    const shortlist: { i: number; d: number }[] = [];
    for (let i = 0; i < n; i++) {
      if (done[i] || waiting[i]! > 0) continue;
      const d = bboxDistance(boxes[i]!, cur);
      if (shortlist.length < k) {
        shortlist.push({ i, d });
        shortlist.sort((a, b) => a.d - b.d);
      } else if (d < shortlist[k - 1]!.d) {
        shortlist[k - 1] = { i, d };
        shortlist.sort((a, b) => a.d - b.d);
      }
    }
    // Exact pass: best entry point on each shortlisted path.
    let best = { i: shortlist[0]!.i, d: Infinity, vertex: 0, reverse: false };
    for (const { i } of shortlist) {
      const p = paths[i]!;
      if (p.closed) {
        p.points.forEach((q, v) => {
          const d = Math.hypot(q.x - cur.x, q.y - cur.y);
          if (d < best.d) best = { i, d, vertex: v, reverse: false };
        });
      } else {
        const a = p.points[0]!;
        const b = p.points[p.points.length - 1]!;
        const da = Math.hypot(a.x - cur.x, a.y - cur.y);
        const db = Math.hypot(b.x - cur.x, b.y - cur.y);
        if (da < best.d) best = { i, d: da, vertex: 0, reverse: false };
        if (db < best.d) best = { i, d: db, vertex: 0, reverse: true };
      }
    }

    const p = paths[best.i]!;
    let pts = p.points;
    if (p.closed && best.vertex > 0) pts = [...pts.slice(best.vertex), ...pts.slice(0, best.vertex)];
    if (best.reverse) pts = [...pts].reverse();
    out.push({ ...p, points: pts });
    done[best.i] = true;
    for (const j of containers[best.i]!) waiting[j]!--;
    cur = p.closed ? pts[0]! : pts[pts.length - 1]!;
  }
  return out;
}

/** Total tool-up travel for a sequence of paths, starting from `start`. */
export function travelLength(paths: readonly Polyline[], start: Point = { x: 0, y: 0 }): number {
  let cur = start;
  let total = 0;
  for (const p of paths) {
    const first = p.points[0]!;
    total += Math.hypot(first.x - cur.x, first.y - cur.y);
    cur = p.closed ? first : p.points[p.points.length - 1]!;
  }
  return total;
}
