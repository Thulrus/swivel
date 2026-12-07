import { describe, expect, it } from "vitest";
import { createDesign, placedSize, worldPaths } from "../src/core/design";
import { boundsOf, type CutPath } from "../src/core/geometry/types";

const rect = (x: number, y: number, w: number, h: number): CutPath => ({
  id: "r", enabled: true, closed: true,
  points: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }],
});
const rounded = (b: ReturnType<typeof boundsOf>) => [b!.minX, b!.minY, b!.maxX, b!.maxY].map((n) => Math.round(n * 1000) / 1000);

describe("designs", () => {
  it("keeps the original position by default and normalises local geometry", () => {
    const d = createDesign("a", [rect(30, 40, 20, 10)]);
    expect([d.x, d.y, d.width, d.height]).toEqual([30, 40, 20, 10]);
    expect(rounded(boundsOf(d.paths))).toEqual([0, 0, 20, 10]);
    expect(rounded(boundsOf(worldPaths(d)))).toEqual([30, 40, 50, 50]);
  });

  it("places at an explicit position", () => {
    const d = createDesign("a", [rect(500, 500, 20, 10)], { x: 10, y: 10 });
    expect(rounded(boundsOf(worldPaths(d)))).toEqual([10, 10, 30, 20]);
  });

  it("rotation keeps the top-left at (x, y) and swaps the size", () => {
    const d = { ...createDesign("a", [rect(0, 0, 20, 10)], { x: 10, y: 10 }), rotation: 90 };
    expect(rounded(boundsOf(worldPaths(d)))).toEqual([10, 10, 20, 30]);
    const s = placedSize(d);
    expect([s.width, s.height].map(Math.round)).toEqual([10, 20]);
  });

  it("scale and mirror", () => {
    const base = createDesign("a", [rect(0, 0, 20, 10), rect(0, 0, 5, 5)], { x: 0, y: 0 });
    const scaled = { ...base, scale: 2 };
    expect(rounded(boundsOf(worldPaths(scaled)))).toEqual([0, 0, 40, 20]);
    // The small square sits at the left; mirrored, it moves to the right edge.
    const mirrored = { ...base, mirror: true };
    expect(rounded(boundsOf([worldPaths(mirrored)[1]!]))).toEqual([15, 0, 20, 5]);
  });

  it("gives every path a design-scoped id", () => {
    const d = createDesign("a", [rect(0, 0, 1, 1), rect(2, 2, 1, 1)]);
    expect(d.paths.map((p) => p.id)).toEqual([`${d.id}:0`, `${d.id}:1`]);
  });
});
