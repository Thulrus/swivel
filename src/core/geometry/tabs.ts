/**
 * Tabs / bridges: leave small uncut gaps so parts stay attached to the sheet.
 *
 * Plan: walk each closed path by arc length, and every `spacingMm` remove a gap
 * of `widthMm`, splitting the path into open polylines. Avoid placing tabs on corners.
 */

import { NotImplementedError, type Polyline } from "./types";

export interface TabOptions {
  widthMm: number;
  spacingMm: number;
  /** Or a fixed count per path instead of spacing. */
  count?: number;
}

export function addTabs(_paths: readonly Polyline[], _opts: TabOptions): Polyline[] {
  throw new NotImplementedError("Tabs");
}
