import { describe, expect, it } from "vitest";
import { pointInPolygon, polylineLength } from "../src/core/geometry/polygon";
import type { CutPath, Polyline } from "../src/core/geometry/types";
import { weedLines } from "../src/core/geometry/weeding";
import { DEFAULT_PROCESS, isWeedPath, processPaths, WEED_BORDER_ID, type ProcessOptions } from "../src/core/pipeline";

const sq = (id: string, x: number, y: number, s: number): CutPath => ({
  id, enabled: true, closed: true,
  points: [{ x, y }, { x: x + s, y }, { x: x + s, y: y + s }, { x, y: y + s }],
});
const mid = (l: Polyline) => ({ x: (l.points[0]!.x + l.points[1]!.x) / 2, y: (l.points[0]!.y + l.points[1]!.y) / 2 });
const strictlyInside = (l: Polyline, s: CutPath) =>
  [0.01, 0.5, 0.99].some((t) => {
    const [a, b] = l.points as [{ x: number; y: number }, { x: number; y: number }];
    return pointInPolygon({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, s.points);
  });
const frame = { minX: 0, minY: 0, maxX: 200, maxY: 200 };

describe("weed lines", () => {
  it("splits the background into a grid that stops at the design's edges", () => {
    const design = sq("d", 80, 80, 40);
    const lines = weedLines([design], { spacingMm: 50, target: "background", frame });
    // 200 / 50 = 4 pieces each way → 3 lines per axis; the middle ones are interrupted by the square.
    expect(lines.length).toBe(8);
    for (const l of lines) expect(pointInPolygon(mid(l), design.points)).toBe(false);
    // Vertical line at x = 100 runs 0→80 and 120→200, touching the square exactly.
    const v = lines.filter((l) => l.points[0]!.x === 100).map((l) => [l.points[0]!.y, l.points[1]!.y]);
    expect(v).toEqual([[0, 80], [120, 200]]);
  });

  it("never cuts inside the design", () => {
    const design = [sq("a", 20, 20, 30), sq("b", 110, 40, 60), sq("c", 40, 130, 45)];
    const lines = weedLines(design, { spacingMm: 25, target: "background", frame });
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) for (const s of design) expect(strictlyInside(l, s)).toBe(false);
  });

  it("splits a big hole on its own grid and leaves a small hole alone", () => {
    const ring = sq("ring", 0, 0, 200);
    const bigHole = sq("big", 10, 10, 120); // 120 / 50 → 2 pieces → 1 line per axis
    const smallHole = sq("small", 150, 150, 30); // 30 / 50 → 1 piece → no lines
    const lines = weedLines([ring, bigHole, smallHole], { spacingMm: 50, target: "background" });
    expect(lines).toHaveLength(2);
    expect(lines.map((l) => polylineLength(l))).toEqual([120, 120]);
    for (const l of lines) expect(pointInPolygon(mid(l), bigHole.points)).toBe(true);
  });

  it("inverted: splits the design shapes, not the background", () => {
    const big = sq("big", 0, 0, 100);
    const hole = sq("hole", 40, 40, 20); // its inside is waste even in invert mode
    const lines = weedLines([big, hole], { spacingMm: 50, target: "design", frame });
    expect(lines).toHaveLength(4); // x = 50 and y = 50, each broken by the hole
    for (const l of lines) {
      expect(pointInPolygon(mid(l), big.points)).toBe(true);
      expect(strictlyInside(l, hole)).toBe(false);
    }
  });

  it("drops slivers shorter than the minimum", () => {
    // Two squares 1 mm apart: the line crossing the gap would make a 1 mm cut.
    const lines = weedLines([sq("a", 0, 0, 99.5), sq("b", 100.5, 0, 99.5)], {
      spacingMm: 50, target: "background", frame: { minX: 0, minY: 0, maxX: 200, maxY: 99.5 },
    });
    for (const l of lines) expect(polylineLength(l)).toBeGreaterThanOrEqual(1.5);
  });
});

describe("weed lines in the pipeline", () => {
  const opts = (o: Partial<ProcessOptions>): ProcessOptions => ({ ...DEFAULT_PROCESS, overcutMm: 0, ...o });

  it("splitting the background turns on the border and cuts it last", () => {
    const { paths } = processPaths(
      [sq("d", 10, 10, 20), sq("e", 120, 120, 20)],
      opts({ weedLines: { enabled: true, size: "small", target: "background" } }),
    );
    expect(paths.at(-1)!.id).toBe(WEED_BORDER_ID);
    expect(paths.filter((p) => isWeedPath(p.id)).length).toBeGreaterThan(1);
    expect(paths.some((p) => p.id === "d")).toBe(true);
  });

  it("skips stubs across the thin margin inside the border", () => {
    const { paths } = processPaths(
      [sq("d", 50, 50, 100)],
      opts({ weedLines: { enabled: true, size: "small", target: "background" } }),
    );
    expect(paths.filter((p) => isWeedPath(p.id)).map((p) => p.id)).toEqual([WEED_BORDER_ID]);
  });

  it("splitting the design doesn't add a border", () => {
    const { paths } = processPaths(
      [sq("d", 0, 0, 120)],
      opts({ weedLines: { enabled: true, size: "medium", target: "design" } }),
    );
    expect(paths.some((p) => p.id === WEED_BORDER_ID)).toBe(false);
    expect(paths.filter((p) => isWeedPath(p.id))).toHaveLength(2);
  });

  it("is off by default", () => {
    const { paths } = processPaths([sq("d", 0, 0, 120)], opts({}));
    expect(paths).toHaveLength(1);
  });
});
