/**
 * Weeding helpers.
 *
 * Plan (Clipper2 for offsetting):
 *  - Weed border: rectangle (or offset hull) around the design with a margin.
 *  - Weed lines: cut lines between separated elements so the excess peels in pieces.
 */

import { NotImplementedError, type Polyline } from "./types";

export function weedBorder(_paths: readonly Polyline[], _marginMm: number): Polyline {
  throw new NotImplementedError("Weed border");
}

export function weedLines(_paths: readonly Polyline[], _marginMm: number): Polyline[] {
  throw new NotImplementedError("Weed lines");
}
