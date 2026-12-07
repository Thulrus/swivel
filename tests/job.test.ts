import { describe, expect, it } from "vitest";
import { encode } from "../src/core/gpgl";
import { DEFAULT_SETTINGS, JobError, jobCommands, planJob, type CutSettings } from "../src/core/job";
import { MACHINES } from "../src/core/machines";
import { testPattern } from "../src/core/testPattern";
import { parseStream } from "../src/transport/simulator";

const portrait2 = MACHINES.find((m) => m.id === "portrait2")!;
const square = [{ closed: true, points: [{ x: 10, y: 10 }, { x: 20, y: 10 }, { x: 20, y: 20 }, { x: 10, y: 20 }] }];
const settings = (over: Partial<CutSettings> = {}): CutSettings => ({ ...DEFAULT_SETTINGS, ...over });

describe("planJob (classic family)", () => {
  it("produces the expected command stream for a cut", () => {
    const job = planJob(square, settings({ mode: "cut", speed: 5, pressure: 12 }), portrait2);
    expect(jobCommands(job)).toMatchInlineSnapshot(`
      [
        "FW300",
        "!5",
        "FX12",
        "FC18",
        "FY1",
        "FN0",
        "TB50,0",
        "FE0,0",
        "\\0,0",
        "Z6100,4060",
        "L0",
        "FE0,0",
        "FF0,0,0",
        "M200,200",
        "D200,400",
        "D400,400",
        "D400,200",
        "D200,200",
        "H",
      ]
    `);
  });

  it("move-only never lowers the tool", () => {
    const job = planJob(testPattern(25, 10, 10), settings({ mode: "move-only" }), portrait2);
    const parsed = parseStream(encode(jobCommands(job)));
    expect(parsed.segments.length).toBeGreaterThan(0);
    expect(parsed.segments.every((s) => !s.down)).toBe(true);
    expect(parsed.commands.some((c) => c.startsWith("D"))).toBe(false);
  });

  it("pen mode uses zero blade offset", () => {
    const cmds = jobCommands(planJob(square, settings({ mode: "pen", bladeOffsetMm: 0.9 }), portrait2));
    expect(cmds).toContain("FC0");
  });

  it("sets AutoBlade depth only when cutting, with J1 first", () => {
    const cut = jobCommands(planJob(square, settings({ mode: "cut", autoBladeDepth: 3 }), portrait2));
    expect(cut.indexOf("J1")).toBeGreaterThan(-1);
    expect(cut.indexOf("TF3,1")).toBe(cut.indexOf("J1") + 1);
    const trace = jobCommands(planJob(square, settings({ mode: "move-only", autoBladeDepth: 3 }), portrait2));
    expect(trace).not.toContain("TF3,1");
  });

  it("clamps speed and force to the machine's range, with warnings", () => {
    const job = planJob(square, settings({ speed: 99, pressure: 0 }), portrait2);
    expect(jobCommands(job)).toContain("!10");
    expect(jobCommands(job)).toContain("FX1");
    expect(job.warnings).toHaveLength(2);
  });

  it("repeats paths for multiple passes", () => {
    const job = planJob(square, settings({ mode: "cut", passes: 2 }), portrait2);
    expect(jobCommands(job).filter((c) => typeof c === "string" && c.startsWith("M200,200"))).toHaveLength(2);
  });

  it("rejects points outside the cutting area", () => {
    const bad = [{ closed: false, points: [{ x: 0, y: 0 }, { x: 250, y: 10 }] }];
    expect(() => planJob(bad, settings(), portrait2)).toThrow(JobError);
  });

  it("rejects an area wider than the machine", () => {
    expect(() => planJob(square, settings({ areaWidthMm: 300 }), portrait2)).toThrow(/exceeds/);
  });

  it("refuses machine families that aren't implemented yet", () => {
    const cameo4 = MACHINES.find((m) => m.id === "cameo4")!;
    expect(() => planJob(square, settings(), cameo4)).toThrow(/not support/);
  });

  it("feeds past the job when asked", () => {
    const cmds = jobCommands(planJob(square, settings({ endPosition: "below" }), portrait2));
    expect(cmds.slice(-2)).toEqual(["M500,0", "SO0"]);
  });
});
