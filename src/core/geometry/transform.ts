/** Layout transforms applied before planning: translate, scale, rotate, mirror (for HTV). */

import type { Point, Polyline } from "./types";

/** 2D affine matrix [a, b, c, d, e, f], matching SVG's matrix(a b c d e f). */
export type Matrix = readonly [number, number, number, number, number, number];

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export const translate = (tx: number, ty: number): Matrix => [1, 0, 0, 1, tx, ty];
export const scale = (sx: number, sy = sx): Matrix => [sx, 0, 0, sy, 0, 0];
export function rotate(deg: number): Matrix {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [c, s, -s, c, 0, 0];
}

export function applyToPoint(m: Matrix, p: Point): Point {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] };
}

export function applyToPolylines(m: Matrix, paths: readonly Polyline[]): Polyline[] {
  return paths.map((pl) => ({ ...pl, points: pl.points.map((p) => applyToPoint(m, p)) }));
}

/** Mirror horizontally about the vertical line x = axisX (iron-on / HTV). */
export function mirrorX(axisX: number): Matrix {
  return [-1, 0, 0, 1, 2 * axisX, 0];
}
