/**
 * Job planner: turns polylines (mm) plus settings into a GP-GL command list.
 *
 * The output of this module is the single source of truth. The simulator
 * renders it, the transport sends it, and tests snapshot it. Nothing else
 * should invent commands.
 */

import { Cmd, type Command } from "./gpgl";
import { isFamilyImplemented, type MachineProfile } from "./machines";
import type { Polyline } from "./geometry/types";
import { clamp } from "./units";

export type ToolMode =
  /** Trace every path with the tool UP. Nothing touches the media. The safest first test. */
  | "move-only"
  /** Pen/sketch tool: no blade offset, light pressure. */
  | "pen"
  /** Real cut with a swivel blade. */
  | "cut";

export type EndPosition =
  /** Return the carriage to the home position (media stays where it is). */
  | "home"
  /** Feed the media out past the job and make that the new origin. */
  | "below";

export interface CutSettings {
  mode: ToolMode;
  /** Machine speed units (1..profile.speedMax). */
  speed: number;
  /** Machine force units (1..profile.pressureMax). */
  pressure: number;
  /** Swivel-blade offset, mm. Standard Silhouette blades are about 0.9 mm. Ignored for pen and move-only modes. */
  bladeOffsetMm: number;
  /** AutoBlade depth (0..10) or null to leave the blade alone. */
  autoBladeDepth: number | null;
  /** How many times to repeat each path. */
  passes: number;
  /** Media code for `FW` (classic machines). 300 = custom. null to skip. */
  mediaCode: number | null;
  trackEnhancing: boolean;
  endPosition: EndPosition;
  /** Cutting area (mm). Every coordinate must fall inside it. */
  areaWidthMm: number;
  areaHeightMm: number;
}

export const DEFAULT_SETTINGS: CutSettings = {
  mode: "move-only",
  speed: 3,
  pressure: 10,
  bladeOffsetMm: 0.9,
  autoBladeDepth: null,
  passes: 1,
  mediaCode: 300,
  trackEnhancing: false,
  endPosition: "home",
  areaWidthMm: 203,
  areaHeightMm: 305,
};

export interface PlannedJob {
  /** Tool settings. (Device init is the session's job.) */
  setup: Command[];
  /** Cutting-area definition and motion. */
  body: Command[];
  /** Park / home. */
  trailer: Command[];
  warnings: string[];
}

export class JobError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JobError";
  }
}

/** Check that every point is within the cutting area. Returns a list of problems. */
export function validateBounds(paths: readonly Polyline[], s: CutSettings): string[] {
  const problems: string[] = [];
  paths.forEach((pl, i) => {
    for (const p of pl.points) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
        problems.push(`path ${i}: non-finite coordinate`);
        return;
      }
      if (p.x < 0 || p.y < 0 || p.x > s.areaWidthMm || p.y > s.areaHeightMm) {
        problems.push(
          `path ${i}: point (${p.x.toFixed(2)}, ${p.y.toFixed(2)}) mm is outside the ${s.areaWidthMm}×${s.areaHeightMm} mm cutting area`,
        );
        return;
      }
    }
  });
  return problems;
}

export function planJob(paths: readonly Polyline[], settings: CutSettings, machine: MachineProfile): PlannedJob {
  if (!isFamilyImplemented(machine)) {
    throw new JobError(
      `${machine.name} uses the "${machine.family}" command family, which Swivel does not support yet.`,
    );
  }
  if (settings.areaWidthMm > machine.widthMm + 0.01) {
    throw new JobError(`Cutting area width ${settings.areaWidthMm} mm exceeds ${machine.name}'s ${machine.widthMm} mm.`);
  }
  if (settings.areaHeightMm > machine.maxLengthMm) {
    throw new JobError(`Cutting area length ${settings.areaHeightMm} mm exceeds ${machine.name}'s ${machine.maxLengthMm} mm.`);
  }
  const problems = validateBounds(paths, settings);
  if (problems.length) throw new JobError(problems.join("\n"));

  const warnings: string[] = [];
  const speed = clamp(Math.round(settings.speed), 1, machine.speedMax);
  const pressure = clamp(Math.round(settings.pressure), 1, machine.pressureMax);
  if (speed !== settings.speed) warnings.push(`speed clamped to ${speed}`);
  if (pressure !== settings.pressure) warnings.push(`pressure clamped to ${pressure}`);

  const toolDown = settings.mode !== "move-only";
  const offset = settings.mode === "cut" ? clamp(settings.bladeOffsetMm, 0, 2.3) : 0;

  // ---- setup (classic family: Portrait, Portrait 2, Cameo 1/2) ----
  // Note: the ESC EOT init + FG handshake is done by the session (see session.ts), not here.
  const setup: Command[] = [];
  if (settings.mediaCode !== null) setup.push(Cmd.media(clamp(Math.round(settings.mediaCode), 100, 300)));
  setup.push(Cmd.speed(speed), Cmd.pressure(pressure), Cmd.cutterOffset(offset));

  if (settings.autoBladeDepth !== null) {
    if (!machine.autoBlade) {
      warnings.push(`${machine.name} has no AutoBlade; depth setting ignored`);
    } else if (settings.mode === "cut") {
      // On a Portrait 2, TF alone reportedly leaves the wrong depth; selecting J1 first fixes it.
      setup.push(Cmd.selectTool(1), Cmd.autoBladeDepth(clamp(Math.round(settings.autoBladeDepth), 0, 10)));
    }
  }

  setup.push(
    Cmd.trackEnhancing(settings.trackEnhancing),
    Cmd.orientationReset(),
    Cmd.orientation(false),
    Cmd.liftMode(false),
  );

  // ---- body ----
  const body: Command[] = [
    Cmd.upperLeft(0, 0),
    Cmd.lowerRight(settings.areaHeightMm, settings.areaWidthMm),
    Cmd.lineType(0),
    Cmd.liftMode(false),
    Cmd.sharpenCorners(0, 0),
  ];

  const passes = clamp(Math.round(settings.passes), 1, 10);
  let maxY = 0;
  for (const pl of paths) {
    if (pl.points.length < 2) continue;
    const pts = pl.closed ? [...pl.points, pl.points[0]!] : pl.points;
    for (let pass = 0; pass < passes; pass++) {
      const first = pts[0]!;
      body.push(Cmd.move(first.x, first.y));
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i]!;
        body.push(toolDown ? Cmd.draw(p.x, p.y) : Cmd.move(p.x, p.y));
      }
    }
    for (const p of pts) maxY = Math.max(maxY, p.y);
  }

  // ---- trailer ----
  const trailer: Command[] =
    settings.endPosition === "home" ? [Cmd.home()] : [Cmd.move(0, Math.min(maxY + 5, settings.areaHeightMm)), Cmd.setOrigin()];

  return { setup, body, trailer, warnings };
}

export function jobCommands(job: PlannedJob): Command[] {
  return [...job.setup, ...job.body, ...job.trailer];
}
