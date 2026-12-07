/**
 * Overcut: on closed paths, continue a little past the start point so the
 * cut fully closes. A drag knife lags behind and often leaves a tiny uncut
 * bridge at the seam.
 */

import { NotImplementedError, type Polyline } from "./types";

export function addOvercut(_paths: readonly Polyline[], _overcutMm: number): Polyline[] {
  throw new NotImplementedError("Overcut");
}
