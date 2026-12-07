/**
 * Path ordering and direction.
 *
 * Plan:
 *  - Inner contours before the contours that contain them (so pieces don't shift on the mat).
 *  - Within that constraint, greedy nearest-neighbour to minimise travel, choosing the
 *    best start vertex on closed paths.
 *  - Optional consistent direction (CW/CCW) for blade quality.
 */

import { NotImplementedError, type Polyline } from "./types";

export function orderPaths(_paths: readonly Polyline[]): Polyline[] {
  throw new NotImplementedError("Path ordering");
}
