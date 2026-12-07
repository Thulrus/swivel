// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { pathDataToPolylines } from "../src/core/geometry/pathData";
import { importSvg, lengthToMm } from "../src/core/geometry/svgImport";
import { IDENTITY, parseTransform } from "../src/core/geometry/transform";
import { boundsOf } from "../src/core/geometry/types";

const svg = (attrs: string, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" ${attrs}>${body}</svg>`;
const close = (a: number, b: number, eps = 0.01) => expect(Math.abs(a - b)).toBeLessThan(eps);

describe("units", () => {
  it("converts CSS lengths to mm", () => {
    expect(lengthToMm("10mm", 96)).toBe(10);
    expect(lengthToMm("1in", 96)).toBe(25.4);
    expect(lengthToMm("96", 96)).toBeCloseTo(25.4);
    expect(lengthToMm("72pt", 96)).toBeCloseTo(25.4);
    expect(lengthToMm("100%", 96)).toBeNull();
  });

  it("Inkscape-style mm document: 1 user unit = 1 mm", () => {
    const r = importSvg(svg(`width="210mm" height="297mm" viewBox="0 0 210 297"`, `<rect x="10" y="20" width="30" height="40"/>`));
    const b = boundsOf(r.paths)!;
    expect([b.minX, b.minY, b.maxX, b.maxY]).toEqual([10, 20, 40, 60]);
    expect(r.pageWidthMm).toBe(210);
  });

  it("px documents use 96 dpi by default and honour fallbackDpi", () => {
    const doc = svg(`width="96" height="96"`, `<rect width="96" height="96"/>`);
    close(boundsOf(importSvg(doc).paths)!.maxX, 25.4);
    close(boundsOf(importSvg(doc, { fallbackDpi: 72 }).paths)!.maxX, 33.867);
  });

  it("Illustrator files are 72 px per inch", () => {
    const doc = `<?xml version="1.0"?><!-- Generator: Adobe Illustrator 28.0.0, SVG Export Plug-In -->` + svg(`viewBox="0 0 72 72"`, `<rect width="72" height="72"/>`);
    const r = importSvg(doc);
    expect(r.generator).toBe("illustrator");
    expect(r.dpi).toBe(72);
    close(boundsOf(r.paths)!.maxX, 25.4);
  });

  it("viewBox scales into width/height", () => {
    const r = importSvg(svg(`width="50mm" height="50mm" viewBox="0 0 100 100"`, `<rect width="100" height="100"/>`));
    close(boundsOf(r.paths)!.maxX, 50);
  });
});

describe("path data", () => {
  it("parses compact numbers and packed arc flags", () => {
    const pls = pathDataToPolylines("M0,0L10-5l.5.5 1.5.5a1 1 0 00 2 0", IDENTITY);
    expect(pls).toHaveLength(1);
    const pts = pls[0]!.points;
    expect(pts[1]).toEqual({ x: 10, y: -5 });
    expect(pts[2]).toEqual({ x: 10.5, y: -4.5 });
    expect(pts[3]).toEqual({ x: 12, y: -4 });
    close(pts.at(-1)!.x, 14);
  });

  it("splits subpaths and marks closed ones", () => {
    const pls = pathDataToPolylines("M0 0 H10 V10 Z M20 20 L30 30", IDENTITY);
    expect(pls.map((p) => p.closed)).toEqual([true, false]);
    expect(pls[0]!.points).toHaveLength(3); // closing point implied, not duplicated
  });

  it("implicit lineto after moveto", () => {
    const pls = pathDataToPolylines("m 0 0 10 0 0 10", IDENTITY);
    expect(pls[0]!.points).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]);
  });

  it("flattens curves within tolerance", () => {
    // Quarter circle via cubic (kappa approximation), r = 100 mm.
    const k = 0.5522847498 * 100;
    const pls = pathDataToPolylines(`M100 0 C100 ${k} ${k} 100 0 100`, IDENTITY, 0.02);
    for (const p of pls[0]!.points) close(Math.hypot(p.x, p.y), 100, 0.05);
    expect(pls[0]!.points.length).toBeGreaterThan(10);
  });

  it("smooth curves reflect the previous control point", () => {
    const a = pathDataToPolylines("M0 0 C0 10 10 10 10 0 S20 -10 20 0", IDENTITY)[0]!.points;
    const b = pathDataToPolylines("M0 0 C0 10 10 10 10 0 C10 -10 20 -10 20 0", IDENTITY)[0]!.points;
    expect(a).toEqual(b);
  });
});

describe("shapes", () => {
  it("circles are accurate in mm", () => {
    const r = importSvg(svg(`width="100mm" height="100mm" viewBox="0 0 100 100"`, `<circle cx="50" cy="50" r="20"/>`), { toleranceMm: 0.01 });
    expect(r.paths).toHaveLength(1);
    expect(r.paths[0]!.closed).toBe(true);
    for (const p of r.paths[0]!.points) close(Math.hypot(p.x - 50, p.y - 50), 20, 0.02);
  });

  it("rounded rects, ellipses, lines, polygons", () => {
    const r = importSvg(
      svg(`viewBox="0 0 100 100" width="100mm" height="100mm"`,
        `<rect x="0" y="0" width="20" height="10" rx="3"/>
         <ellipse cx="50" cy="50" rx="10" ry="5"/>
         <line x1="0" y1="90" x2="10" y2="90"/>
         <polygon points="60,60 70,60 65,70"/>
         <polyline points="80 80, 90 80 90 90"/>`),
    );
    expect(r.paths.map((p) => p.closed)).toEqual([true, true, false, true, false]);
    const rr = boundsOf([r.paths[0]!])!;
    expect([rr.minX, rr.minY, rr.maxX, rr.maxY].map((n) => Math.round(n * 100) / 100)).toEqual([0, 0, 20, 10]);
  });
});

describe("document structure", () => {
  it("applies nested transforms", () => {
    expect(parseTransform("translate(10,20) scale(2)")).toEqual([2, 0, 0, 2, 10, 20]);
    const r = importSvg(svg(`width="100mm" height="100mm" viewBox="0 0 100 100"`, `<g transform="translate(10 10)"><rect transform="scale(2)" width="5" height="5"/></g>`));
    const b = boundsOf(r.paths)!;
    expect([b.minX, b.maxX]).toEqual([10, 20]);
  });

  it("rotate about a point", () => {
    const r = importSvg(svg(`width="100mm" height="100mm" viewBox="0 0 100 100"`, `<line x1="50" y1="50" x2="60" y2="50" transform="rotate(90 50 50)"/>`));
    const end = r.paths[0]!.points[1]!;
    close(end.x, 50);
    close(end.y, 60);
  });

  it("expands <use>, skips defs and hidden layers", () => {
    const r = importSvg(
      svg(`width="100mm" height="100mm" viewBox="0 0 100 100"`,
        `<defs><rect id="sq" width="10" height="10"/></defs>
         <use xlink:href="#sq" x="5" y="5"/>
         <use href="#sq" x="50" y="50"/>
         <g inkscape:groupmode="layer" inkscape:label="Hidden" style="display:none"><circle r="5" cx="20" cy="20"/></g>
         <rect width="1" height="1" visibility="hidden"/>`),
    );
    expect(r.paths).toHaveLength(2);
    expect(boundsOf([r.paths[1]!])!.minX).toBe(50);
  });

  it("records colors (stroke first, CSS classes, inheritance) and Inkscape layers", () => {
    const r = importSvg(
      svg(`width="100mm" height="100mm" viewBox="0 0 100 100"`,
        `<style>.st0{fill:none;stroke:#F00}</style>
         <g inkscape:groupmode="layer" inkscape:label="Outline" stroke="blue">
           <rect width="5" height="5" fill="#0f0"/>
           <rect class="st0" x="10" width="5" height="5"/>
           <rect x="20" width="5" height="5" style="stroke:rgb(0,128,0)"/>
         </g>
         <rect x="30" width="5" height="5" fill="black"/>`),
    );
    expect(r.paths.map((p) => p.color)).toEqual(["#0000ff", "#ff0000", "#008000", "#000000"]);
    expect(r.paths.map((p) => p.layer)).toEqual(["Outline", "Outline", "Outline", undefined]);
  });

  it("warns about text and rejects non-SVG", () => {
    const r = importSvg(svg(`width="10mm" height="10mm"`, `<text>hi</text>`));
    expect(r.warnings.join(" ")).toMatch(/Object to Path/);
    expect(() => importSvg("<html></html>")).toThrow(/not a valid SVG/);
  });
});
