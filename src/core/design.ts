/**
 * Designs: imported artwork placed on the mat.
 *
 * A design's paths are stored in *local* mm with their bounding box at the
 * origin. Placement (position, scale, rotation, mirror) is applied on demand
 * by `worldPaths`, so geometry is never re-imported or mutated by layout
 * changes.
 */

import { applyToPolylines, mirrorX, multiply, rotate, scale, translate, type Matrix } from "./geometry/transform";
import { boundsOf, type Bounds, type CutPath } from "./geometry/types";

export interface Design {
  id: string;
  name: string;
  /** Paths in local mm, bounding box starting at (0,0). */
  paths: readonly CutPath[];
  /** Local size, mm. */
  width: number;
  height: number;
  /** Top-left of the placed bounding box on the mat, mm. */
  x: number;
  y: number;
  /** Uniform scale factor (1 = 100%). */
  scale: number;
  /** Degrees, clockwise. */
  rotation: number;
  /** Mirror horizontally (for heat-transfer vinyl). */
  mirror: boolean;
}

let nextId = 1;

/** Create a design from imported paths, normalised so the bbox starts at (0,0). */
export function createDesign(name: string, paths: readonly CutPath[], at?: { x: number; y: number }): Design {
  const b = boundsOf(paths) ?? { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  const local = applyToPolylines(translate(-b.minX, -b.minY), paths) as CutPath[];
  const id = `d${nextId++}`;
  return {
    id,
    name,
    paths: local.map((p, i) => ({ ...p, id: `${id}:${i}` })),
    width: b.maxX - b.minX,
    height: b.maxY - b.minY,
    x: at?.x ?? b.minX,
    y: at?.y ?? b.minY,
    scale: 1,
    rotation: 0,
    mirror: false,
  };
}

/** The scale / rotation / mirror part of the placement, about the local centre. */
function shapeMatrix(d: Design): Matrix {
  let m: Matrix = translate(-d.width / 2, -d.height / 2);
  if (d.mirror) m = multiply(mirrorX(0), m);
  m = multiply(scale(d.scale), m);
  m = multiply(rotate(d.rotation), m);
  return m;
}

/** Bounds of the transformed design before translation to (x, y). */
function shapedBounds(d: Design): Bounds {
  const pts = applyToPolylines(shapeMatrix(d), d.paths);
  return boundsOf(pts) ?? { minX: 0, minY: 0, maxX: 0, maxY: 0 };
}

/** Full local → mat matrix. */
export function placementMatrix(d: Design): Matrix {
  const b = shapedBounds(d);
  return multiply(translate(d.x - b.minX, d.y - b.minY), shapeMatrix(d));
}

/** Paths in mat coordinates (mm). */
export function worldPaths(d: Design): CutPath[] {
  return applyToPolylines(placementMatrix(d), d.paths) as CutPath[];
}

/** Placed size on the mat, mm. */
export function placedSize(d: Design): { width: number; height: number } {
  const b = shapedBounds(d);
  return { width: b.maxX - b.minX, height: b.maxY - b.minY };
}
