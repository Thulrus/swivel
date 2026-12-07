/**
 * The calibration pattern: a square with a triangle inside, plus a small
 * square in the top-left corner.
 *
 * The triangle points "up" (towards the origin edge) and the marker sits
 * nearest the origin, so if the result on the media is mirrored or
 * rotated relative to the preview, you'll see it immediately.
 */

import type { Polyline } from "./geometry/types";

export function testPattern(sizeMm: number, originXMm: number, originYMm: number): Polyline[] {
  const s = sizeMm;
  const at = (fx: number, fy: number) => ({ x: originXMm + fx * s, y: originYMm + fy * s });
  return [
    // Orientation marker first: small square near the origin corner.
    { closed: true, points: [at(0.08, 0.08), at(0.2, 0.08), at(0.2, 0.2), at(0.08, 0.2)] },
    // Triangle pointing towards the origin edge.
    { closed: true, points: [at(0.5, 0.2), at(0.8, 0.8), at(0.2, 0.8)] },
    // Outer square last, so the piece doesn't shift before the inner cuts are done.
    { closed: true, points: [at(0, 0), at(1, 0), at(1, 1), at(0, 1)] },
  ];
}
