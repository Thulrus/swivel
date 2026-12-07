/**
 * Overcut: on closed paths, continue a little past the start point so the
 * cut fully closes. A drag knife lags behind and otherwise often leaves a
 * tiny uncut bridge at the seam.
 */

import { extractLoop, polylineLength } from "./polygon";
import type { Polyline } from "./types";

export function addOvercut<T extends Polyline>(path: T, overcutMm: number): T {
  if (!path.closed || overcutMm <= 0 || path.points.length < 3) return path;
  const L = polylineLength(path);
  const extra = extractLoop(path.points, 0, Math.min(overcutMm, L));
  // Full lap back to the start, then the extra distance (skip its first point: it *is* the start).
  return { ...path, closed: false, points: [...path.points, path.points[0]!, ...extra.slice(1)] };
}
