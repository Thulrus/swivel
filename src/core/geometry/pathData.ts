/**
 * SVG path data → polylines in millimetres.
 *
 * Handles the full path grammar (M L H V C S Q T A Z, relative and absolute,
 * implicit repeats, compact numbers like "1.5.5" and "-1-2", and packed arc
 * flags like "a1 1 0 00 1 1").
 *
 * Curves are transformed *before* they are flattened. Affine transforms
 * map Béziers to Béziers exactly, so the tolerance is honoured in final mm
 * however the SVG was scaled.
 */

import { applyToPoint, type Matrix } from "./transform";
import type { Point, Polyline } from "./types";

const MAX_DEPTH = 18;

export class PathScanner {
  private i = 0;
  constructor(private readonly s: string) {}

  private skipSeparators() {
    while (this.i < this.s.length && /[\s,]/.test(this.s[this.i]!)) this.i++;
  }

  atEnd(): boolean {
    this.skipSeparators();
    return this.i >= this.s.length;
  }

  /** Next char is a command letter? (doesn't consume) */
  peekCommand(): string | null {
    this.skipSeparators();
    const c = this.s[this.i];
    return c && /[MmZzLlHhVvCcSsQqTtAa]/.test(c) ? c : null;
  }

  readCommand(): string {
    const c = this.peekCommand();
    if (!c) throw new Error(`Expected a path command at ${this.i}`);
    this.i++;
    return c;
  }

  /** True if a number can be read next. */
  hasNumber(): boolean {
    this.skipSeparators();
    return /[-+.\d]/.test(this.s[this.i] ?? "");
  }

  readNumber(): number {
    this.skipSeparators();
    const m = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/.exec(this.s.slice(this.i));
    if (!m) throw new Error(`Expected a number at ${this.i} in path data`);
    this.i += m[0].length;
    return Number(m[0]);
  }

  /** Arc flags are a single 0/1 character and may be packed without separators. */
  readFlag(): boolean {
    this.skipSeparators();
    const c = this.s[this.i];
    if (c !== "0" && c !== "1") throw new Error(`Expected an arc flag at ${this.i}`);
    this.i++;
    return c === "1";
  }
}

/** Flatten a cubic Bézier (already in mm) into `out`, excluding p0. */
function flattenCubic(p0: Point, p1: Point, p2: Point, p3: Point, tol: number, out: Point[], depth = 0) {
  const dx = p3.x - p0.x;
  const dy = p3.y - p0.y;
  const len = Math.hypot(dx, dy);
  let d1: number;
  let d2: number;
  if (len < 1e-9) {
    d1 = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    d2 = Math.hypot(p2.x - p0.x, p2.y - p0.y);
  } else {
    d1 = Math.abs((p1.x - p0.x) * dy - (p1.y - p0.y) * dx) / len;
    d2 = Math.abs((p2.x - p0.x) * dy - (p2.y - p0.y) * dx) / len;
  }
  if (Math.max(d1, d2) <= tol || depth >= MAX_DEPTH) {
    out.push(p3);
    return;
  }
  const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const p01 = mid(p0, p1);
  const p12 = mid(p1, p2);
  const p23 = mid(p2, p3);
  const p012 = mid(p01, p12);
  const p123 = mid(p12, p23);
  const m = mid(p012, p123);
  flattenCubic(p0, p01, p012, m, tol, out, depth + 1);
  flattenCubic(m, p123, p23, p3, tol, out, depth + 1);
}

/** Largest scale factor a matrix applies to any direction (max singular value). */
export function maxScale(m: Matrix): number {
  const [a, b, c, d] = m;
  const s1 = a * a + b * b + c * c + d * d;
  const s2 = Math.sqrt(Math.max(0, (a * a + b * b - c * c - d * d) ** 2 + 4 * (a * c + b * d) ** 2));
  return Math.sqrt((s1 + s2) / 2);
}

/**
 * Elliptical arc (SVG endpoint parameterisation, user units) → points in mm,
 * excluding the start point. Implements SVG 1.1 appendix F.6.5/F.6.6.
 */
function flattenArc(
  from: Point,
  rxIn: number,
  ryIn: number,
  xRotDeg: number,
  largeArc: boolean,
  sweep: boolean,
  to: Point,
  ctm: Matrix,
  tol: number,
  out: Point[],
) {
  if (from.x === to.x && from.y === to.y) return;
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx === 0 || ry === 0) {
    out.push(applyToPoint(ctm, to));
    return;
  }
  const phi = (xRotDeg * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx2 = (from.x - to.x) / 2;
  const dy2 = (from.y - to.y) / 2;
  const x1p = cos * dx2 + sin * dy2;
  const y1p = -sin * dx2 + cos * dy2;
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
  }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let coef = Math.sqrt(Math.max(0, num / den));
  if (largeArc === sweep) coef = -coef;
  const cxp = (coef * rx * y1p) / ry;
  const cyp = (-coef * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (from.x + to.x) / 2;
  const cy = sin * cxp + cos * cyp + (from.y + to.y) / 2;

  const angle = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const theta1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dTheta = angle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && dTheta > 0) dTheta -= 2 * Math.PI;
  if (sweep && dTheta < 0) dTheta += 2 * Math.PI;

  // Segment count so the chord error stays under tol in final mm.
  const r = Math.max(rx, ry) * maxScale(ctm);
  const step = r > tol ? 2 * Math.acos(Math.max(-1, 1 - tol / r)) : Math.PI / 2;
  const n = Math.max(2, Math.ceil(Math.abs(dTheta) / step));
  for (let k = 1; k <= n; k++) {
    if (k === n) {
      out.push(applyToPoint(ctm, to));
      break;
    }
    const t = theta1 + (dTheta * k) / n;
    const ex = rx * Math.cos(t);
    const ey = ry * Math.sin(t);
    out.push(applyToPoint(ctm, { x: cos * ex - sin * ey + cx, y: sin * ex + cos * ey + cy }));
  }
}

/**
 * Convert path data to polylines (one per subpath), in mm.
 * @param ctm user units → mm
 * @param tol max chord deviation in mm
 */
export function pathDataToPolylines(d: string, ctm: Matrix, tol = 0.02): Polyline[] {
  const sc = new PathScanner(d);
  const result: Polyline[] = [];
  let current: Point[] | null = null;
  let cur: Point = { x: 0, y: 0 };
  let start: Point = { x: 0, y: 0 };
  let lastCtrl: Point | null = null; // reflected control for S/T (user units)
  let lastCmd = "";

  const T = (p: Point) => applyToPoint(ctm, p);
  const finish = (closed: boolean) => {
    if (current && current.length >= 2) result.push({ points: current, closed });
    current = null;
  };
  const begin = (p: Point) => {
    finish(false);
    current = [T(p)];
  };
  const ensureStarted = () => {
    if (!current) current = [T(cur)];
    return current;
  };
  const cubic = (c1: Point, c2: Point, end: Point) => {
    const pts = ensureStarted();
    flattenCubic(T(cur), T(c1), T(c2), T(end), tol, pts);
  };

  while (!sc.atEnd()) {
    let cmd = sc.peekCommand();
    if (cmd) sc.readCommand();
    else {
      // Implicit repeat of the previous command (M becomes L, m becomes l).
      if (!lastCmd || lastCmd === "Z" || lastCmd === "z") throw new Error("Path data has numbers with no command");
      cmd = lastCmd === "M" ? "L" : lastCmd === "m" ? "l" : lastCmd;
    }
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    const ox = rel ? cur.x : 0;
    const oy = rel ? cur.y : 0;
    const pt = (): Point => {
      const x = sc.readNumber();
      const y = sc.readNumber();
      return { x: x + ox, y: y + oy };
    };

    switch (C) {
      case "M": {
        const p = pt();
        begin(p);
        cur = start = p;
        lastCtrl = null;
        break;
      }
      case "L": {
        const p = pt();
        ensureStarted().push(T(p));
        cur = p;
        lastCtrl = null;
        break;
      }
      case "H": {
        const x = sc.readNumber() + ox;
        cur = { x, y: cur.y };
        ensureStarted().push(T(cur));
        lastCtrl = null;
        break;
      }
      case "V": {
        const y = sc.readNumber() + oy;
        cur = { x: cur.x, y };
        ensureStarted().push(T(cur));
        lastCtrl = null;
        break;
      }
      case "C": {
        const c1 = pt();
        const c2 = pt();
        const e = pt();
        cubic(c1, c2, e);
        lastCtrl = c2;
        cur = e;
        break;
      }
      case "S": {
        const c1 = lastCtrl && /[CcSs]/.test(lastCmd) ? { x: 2 * cur.x - lastCtrl.x, y: 2 * cur.y - lastCtrl.y } : cur;
        const c2 = pt();
        const e = pt();
        cubic(c1, c2, e);
        lastCtrl = c2;
        cur = e;
        break;
      }
      case "Q":
      case "T": {
        const q: Point =
          C === "Q"
            ? pt()
            : lastCtrl && /[QqTt]/.test(lastCmd)
              ? { x: 2 * cur.x - lastCtrl.x, y: 2 * cur.y - lastCtrl.y }
              : cur;
        const e = pt();
        // Elevate the quadratic to a cubic.
        const c1 = { x: cur.x + (2 / 3) * (q.x - cur.x), y: cur.y + (2 / 3) * (q.y - cur.y) };
        const c2 = { x: e.x + (2 / 3) * (q.x - e.x), y: e.y + (2 / 3) * (q.y - e.y) };
        cubic(c1, c2, e);
        lastCtrl = q;
        cur = e;
        break;
      }
      case "A": {
        const rx = sc.readNumber();
        const ry = sc.readNumber();
        const rot = sc.readNumber();
        const large = sc.readFlag();
        const sweep = sc.readFlag();
        const e = pt();
        flattenArc(cur, rx, ry, rot, large, sweep, e, ctm, tol, ensureStarted());
        cur = e;
        lastCtrl = null;
        break;
      }
      case "Z": {
        if (current) {
          const pts = current as Point[];
          const first = pts[0]!;
          const last = pts[pts.length - 1]!;
          // Drop an explicit closing point; `closed` implies it.
          if (pts.length > 1 && Math.hypot(first.x - last.x, first.y - last.y) < 1e-6) pts.pop();
        }
        finish(true);
        cur = start;
        lastCtrl = null;
        break;
      }
    }
    lastCmd = cmd;
  }
  finish(false);
  return result.map(dedupe).filter((pl) => pl.points.length >= 2);
}

/** Remove consecutive duplicate points (after rounding to 0.001 mm). */
function dedupe(pl: Polyline): Polyline {
  const out: Point[] = [];
  for (const p of pl.points) {
    const prev = out[out.length - 1];
    if (!prev || Math.abs(prev.x - p.x) > 1e-3 || Math.abs(prev.y - p.y) > 1e-3) out.push(p);
  }
  return { points: out, closed: pl.closed };
}
