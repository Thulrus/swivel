import { describe, expect, it } from "vitest";
import { findFreeSpot } from "../src/core/freeSpot";
import { addOvercut } from "../src/core/geometry/overcut";
import { containment, orderPaths, travelLength } from "../src/core/geometry/ordering";
import { extractLoop, polylineLength } from "../src/core/geometry/polygon";
import { addTabs } from "../src/core/geometry/tabs";
import { boundsOf, type CutPath } from "../src/core/geometry/types";
import { DEFAULT_PROCESS, processPaths, sourceId, WEED_BORDER_ID, type ProcessOptions } from "../src/core/pipeline";

const sq = (id: string, x: number, y: number, s: number): CutPath => ({
  id, enabled: true, closed: true,
  points: [{ x, y }, { x: x + s, y }, { x: x + s, y: y + s }, { x, y: y + s }],
});
const line = (id: string, x0: number, y0: number, x1: number, y1: number): CutPath => ({
  id, enabled: true, closed: false, points: [{ x: x0, y: y0 }, { x: x1, y: y1 }],
});
const opts = (o: Partial<ProcessOptions> = {}): ProcessOptions => ({ ...DEFAULT_PROCESS, overcutMm: 0, ...o });

describe("polygon helpers", () => {
  it("extractLoop walks around a closed path, interpolating ends", () => {
    const s = sq("a", 0, 0, 10).points;
    expect(extractLoop(s, 5, 15)).toEqual([{ x: 5, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }]);
    // Wraps past the start.
    expect(extractLoop(s, 35, 45)).toEqual([{ x: 0, y: 5 }, { x: 0, y: 0 }, { x: 5, y: 0 }]);
  });
});

describe("containment & ordering", () => {
  it("finds nesting depth", () => {
    const { depth } = containment([sq("outer", 0, 0, 100), sq("mid", 10, 10, 50), sq("inner", 20, 20, 10), sq("apart", 200, 0, 10)]);
    expect(depth).toEqual([0, 1, 2, 0]);
  });

  it("cuts insides before the shape around them, even when the outside is closer", () => {
    // The head starts at the origin, right on the outer square's corner.
    const out = orderPaths([sq("outer", 0, 0, 100), sq("hole", 60, 60, 10)]);
    expect(out.map((p) => p.id)).toEqual(["hole", "outer"]);
  });

  it("nested rings come out innermost first", () => {
    const out = orderPaths([sq("a", 0, 0, 100), sq("b", 10, 10, 80), sq("c", 20, 20, 60), sq("d", 30, 30, 40)]);
    expect(out.map((p) => p.id)).toEqual(["d", "c", "b", "a"]);
  });

  it("starts closed paths at the nearest vertex and reverses open paths", () => {
    const out = orderPaths([line("l", 50, 0, 1, 0)], { start: { x: 0, y: 0 } });
    expect(out[0]!.points[0]).toEqual({ x: 1, y: 0 });
    const c = orderPaths([sq("s", 10, 10, 10), sq("far", 500, 500, 1)], { start: { x: 25, y: 25 } });
    expect(c[0]!.points[0]).toEqual({ x: 20, y: 20 });
    expect(c[0]!.points).toHaveLength(4);
  });

  it("reduces travel on a scattered layout", () => {
    // A zig-zag document order across a grid.
    const paths: CutPath[] = [];
    for (let i = 0; i < 25; i++) paths.push(sq(`s${i}`, ((i * 7) % 5) * 30, Math.floor(i / 5) * 30, 10));
    expect(travelLength(orderPaths(paths))).toBeLessThan(travelLength(paths) * 0.7);
  });

  it("duplicate shapes don't deadlock", () => {
    expect(orderPaths([sq("a", 0, 0, 10), sq("b", 0, 0, 10)])).toHaveLength(2);
  });
});

describe("tabs", () => {
  it("splits a closed path into pieces with gaps of the right width", () => {
    const pieces = addTabs(sq("s", 0, 0, 25), { widthMm: 2, spacingMm: 25 }); // L = 100 → 4 tabs
    expect(pieces).toHaveLength(4);
    expect(pieces.every((p) => !p.closed)).toBe(true);
    const cut = pieces.reduce((n, p) => n + polylineLength(p), 0);
    expect(cut).toBeCloseTo(100 - 4 * 2, 6);
    expect(pieces.map((p) => p.id)).toEqual(["s~t0", "s~t1", "s~t2", "s~t3"]);
  });

  it("leaves tiny shapes and open paths alone", () => {
    expect(addTabs(sq("tiny", 0, 0, 1), { widthMm: 2, spacingMm: 10 })[0]!.closed).toBe(true);
    expect(addTabs(line("l", 0, 0, 100, 0), { widthMm: 2, spacingMm: 10 })).toHaveLength(1);
  });
});

describe("overcut", () => {
  it("returns to the start and continues by the overcut distance", () => {
    const o = addOvercut(sq("s", 0, 0, 10), 3);
    expect(o.closed).toBe(false);
    expect(o.points.at(-2)).toEqual({ x: 0, y: 0 });
    expect(o.points.at(-1)).toEqual({ x: 3, y: 0 });
    expect(polylineLength(o)).toBeCloseTo(43);
  });
});

describe("processPaths", () => {
  it("adds a weed border last, clamped to the area", () => {
    const r = processPaths([sq("a", 1, 10, 20)], opts({ weedBorder: { enabled: true, marginMm: 5 } }), { width: 100, height: 100 });
    const border = r.paths.at(-1)!;
    expect(border.id).toBe(WEED_BORDER_ID);
    const b = boundsOf([border])!;
    expect([b.minX, b.minY, b.maxX, b.maxY]).toEqual([0, 5, 26, 35]);
    expect(r.warnings.join()).toMatch(/clipped/);
  });

  it("tabs only outer shapes by default, never the weed border", () => {
    const r = processPaths(
      [sq("outer", 0, 0, 50), sq("inner", 10, 10, 20)],
      opts({ tabs: { enabled: true, widthMm: 1, spacingMm: 50, scope: "outer" }, weedBorder: { enabled: true, marginMm: 3 } }),
    );
    const ids = r.paths.map((p) => p.id);
    expect(ids.filter((id) => id.startsWith("outer~t")).length).toBeGreaterThan(1);
    expect(ids).toContain("inner");
    expect(ids.at(-1)).toBe(WEED_BORDER_ID);
    expect(ids.map(sourceId)).toEqual(["inner", ...ids.filter((i) => i.startsWith("outer")).map(() => "outer"), WEED_BORDER_ID]);
  });

  it("applies overcut to closed paths", () => {
    const r = processPaths([sq("a", 0, 0, 10)], opts({ overcutMm: 1 }));
    expect(polylineLength(r.paths[0]!)).toBeCloseTo(41);
  });

  it("document order keeps the input order", () => {
    const r = processPaths([sq("outer", 0, 0, 100), sq("hole", 60, 60, 10)], opts({ order: "document" }));
    expect(r.paths.map((p) => p.id)).toEqual(["outer", "hole"]);
  });
});

describe("findFreeSpot", () => {
  it("avoids occupied areas", () => {
    const spot = findFreeSpot([{ minX: 0, minY: 0, maxX: 50, maxY: 50 }], { width: 15, height: 15 }, { width: 200, height: 300 });
    expect(spot).not.toBeNull();
    expect(spot!.x >= 53 || spot!.y >= 53).toBe(true);
  });
  it("returns null when the mat is full", () => {
    expect(findFreeSpot([{ minX: 0, minY: 0, maxX: 100, maxY: 100 }], { width: 15, height: 15 }, { width: 100, height: 100 })).toBeNull();
  });
});

import { BUILTIN_MATERIALS } from "../src/core/materials";
describe("materials", () => {
  it("verified presets match what was confirmed on hardware", () => {
    const v = Object.fromEntries(BUILTIN_MATERIALS.filter((m) => m.verifiedOn).map((m) => [m.id, [m.speed, m.pressure, m.autoBladeDepth]]));
    // Portrait 2, 2026-12-06: paper cut cleanly; adhesive vinyl kiss-cut cleanly at depth 2 (depth 1 didn't cut through).
    expect(v).toEqual({ paper: [3, 10, 1], vinyl: [5, 9, 2] });
  });
});
