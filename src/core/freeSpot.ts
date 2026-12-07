/** Find room on the mat for something (e.g. a test cut) that doesn't overlap existing work. */

import type { Bounds } from "./geometry/types";

export function findFreeSpot(
  occupied: readonly Bounds[],
  size: { width: number; height: number },
  area: { width: number; height: number },
  clearanceMm = 3,
  stepMm = 5,
): { x: number; y: number } | null {
  const overlaps = (x: number, y: number) =>
    occupied.some(
      (b) =>
        x < b.maxX + clearanceMm && x + size.width > b.minX - clearanceMm && y < b.maxY + clearanceMm && y + size.height > b.minY - clearanceMm,
    );
  for (let y = clearanceMm; y + size.height <= area.height - clearanceMm; y += stepMm) {
    for (let x = clearanceMm; x + size.width <= area.width - clearanceMm; x += stepMm) {
      if (!overlaps(x, y)) return { x, y };
    }
  }
  return null;
}
