/**
 * Weeding helpers.
 *
 *  - Weed border: a rectangle around the job, so the excess vinyl peels away as one piece.
 *  - Weed lines (planned): cuts between separated elements so large waste areas peel in sections.
 */

import { boundsOf, NotImplementedError, type Polyline } from "./types";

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

export function weedLines(_paths: readonly Polyline[], _marginMm: number): Polyline[] {
  throw new NotImplementedError("Weed lines");
}
