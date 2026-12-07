/**
 * Tabs / bridges: leave small uncut gaps so parts stay attached to the sheet.
 *
 * A closed path of length L gets n = max(1, floor(L / spacing)) tabs, evenly
 * spaced. Each tab removes `widthMm` of cut, so the path becomes n open pieces.
 * Paths too short to hold a tab are left alone.
 */

import { extractLoop, polylineLength } from "./polygon";
import type { Polyline } from "./types";

export interface TabOptions {
  widthMm: number;
  spacingMm: number;
}

export function addTabs<T extends Polyline & { id?: string }>(path: T, opts: TabOptions): T[] {
  if (!path.closed || path.points.length < 3 || opts.widthMm <= 0) return [path];
  const L = polylineLength(path);
  if (L < opts.widthMm * 4) return [path];
  const n = Math.max(1, Math.floor(L / Math.max(opts.spacingMm, opts.widthMm * 4)));
  const pitch = L / n;
  const half = opts.widthMm / 2;
  const pieces: T[] = [];
  for (let k = 0; k < n; k++) {
    // Tab centres sit at (k + 0.5) * pitch; cut from the end of one tab to the start of the next.
    const s0 = (k + 0.5) * pitch + half;
    const s1 = (k + 1.5) * pitch - half;
    const pts = extractLoop(path.points, s0, s1);
    if (pts.length >= 2) pieces.push({ ...path, id: path.id ? `${path.id}~t${k}` : undefined, points: pts, closed: false });
  }
  return pieces;
}
