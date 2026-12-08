/**
 * The geometry pipeline between "paths the user chose" and the job planner:
 *
 *   enabled paths → (+ weed border, weed lines) → order → tabs | overcut → planJob
 *
 * Kept pure and separate from planJob so the preview, the cut and the tests
 * all see exactly the same processed geometry.
 */

import { addOvercut } from "./geometry/overcut";
import { containment, orderPaths } from "./geometry/ordering";
import { addTabs } from "./geometry/tabs";
import type { CutPath } from "./geometry/types";
import { bboxOf } from "./geometry/polygon";
import { WEED_PIECE_MM, weedBorder, weedLines, type WeedPieceSize } from "./geometry/weeding";

export interface ProcessOptions {
  /** "optimized": inside-first + short travel. "document": as listed in the file. */
  order: "optimized" | "document";
  /** Extra cut past the start of closed paths, mm. 0 = off. */
  overcutMm: number;
  tabs: { enabled: boolean; widthMm: number; spacingMm: number; scope: "outer" | "all" };
  weedBorder: { enabled: boolean; marginMm: number };
  /**
   * Split weeding into smaller pieces with straight cuts. "background" splits the
   * waste around the design (and turns the weed border on); "design" splits the
   * design shapes instead, for when those are what gets peeled away.
   */
  weedLines: { enabled: boolean; size: WeedPieceSize; target: "background" | "design" };
}

export const DEFAULT_PROCESS: ProcessOptions = {
  order: "optimized",
  overcutMm: 0.5,
  tabs: { enabled: false, widthMm: 1, spacingMm: 60, scope: "outer" },
  weedBorder: { enabled: false, marginMm: 3 },
  weedLines: { enabled: false, size: "medium", target: "background" },
};

export const WEED_BORDER_ID = "weed-border";
/** Weed line pieces are "weed-lines~N", so they collapse into one entry via sourceId. */
export const WEED_LINES_ID = "weed-lines";
const WEED_COLOR = "#7c9cff";

/** True for the cuts the pipeline adds for weeding (border and lines), not the user's own paths. */
export function isWeedPath(id: string): boolean {
  const s = sourceId(id);
  return s === WEED_BORDER_ID || s === WEED_LINES_ID;
}

export interface ProcessResult {
  paths: CutPath[];
  warnings: string[];
}

export function processPaths(
  input: readonly CutPath[],
  o: ProcessOptions,
  area?: { width: number; height: number },
): ProcessResult {
  const warnings: string[] = [];
  let list: CutPath[] = input.filter((p) => p.points.length >= 2).map((p) => ({ ...p }));
  if (!list.length) return { paths: [], warnings };

  // Decide tab targets before the border exists (otherwise everything is "inside" it).
  const tabbed = new Set<string>();
  if (o.tabs.enabled) {
    const { depth } = containment(list);
    list.forEach((p, i) => {
      if (p.closed && (o.tabs.scope === "all" || depth[i] === 0)) tabbed.add(p.id);
    });
  }

  const lines = o.weedLines ?? DEFAULT_PROCESS.weedLines;
  const splitBackground = lines.enabled && lines.target === "background";
  let frame: CutPath | null = null;
  if (o.weedBorder.enabled || splitBackground) {
    const border = weedBorder(list, o.weedBorder.marginMm, area);
    if (border) {
      if (area) {
        const full = weedBorder(list, o.weedBorder.marginMm)!;
        if (full.points.some((p, i) => p.x !== border.points[i]!.x || p.y !== border.points[i]!.y)) {
          warnings.push("Weed border was clipped to the edge of the cutting area.");
        }
      }
      frame = { ...border, id: WEED_BORDER_ID, color: WEED_COLOR, enabled: true };
    }
  }

  if (lines.enabled) {
    const cuts = weedLines(list, {
      spacingMm: WEED_PIECE_MM[lines.size] ?? WEED_PIECE_MM.medium,
      target: lines.target,
      frame: frame ? bboxOf(frame.points) : null,
    });
    cuts.forEach((c, i) => list.push({ ...c, id: `${WEED_LINES_ID}~${i}`, color: WEED_COLOR, enabled: true }));
  }

  // Added last: it surrounds everything, so it must be cut last in either order mode.
  if (frame) list.push(frame);

  const ordered = o.order === "optimized" ? orderPaths(list) : list;

  const out: CutPath[] = [];
  for (const p of ordered) {
    if (tabbed.has(p.id)) out.push(...(addTabs(p, o.tabs) as CutPath[]));
    else if (p.closed && o.overcutMm > 0) out.push(addOvercut(p, o.overcutMm));
    else out.push(p);
  }
  return { paths: out, warnings };
}

/** The id of the user-visible path a processed piece came from (tabs split paths into "id~tN"). */
export function sourceId(processedId: string): string {
  const i = processedId.indexOf("~");
  return i === -1 ? processedId : processedId.slice(0, i);
}
