/**
 * Material presets.
 *
 * Built-ins are *starting points*, not gospel: blades wear, materials vary,
 * and machines differ. Run a test cut and adjust. Presets marked `verified`
 * have been cut successfully on the named machine.
 */

export interface Material {
  id: string;
  name: string;
  speed: number;
  pressure: number;
  /** AutoBlade depth, or null to leave the blade as it is. */
  autoBladeDepth: number | null;
  passes: number;
  bladeOffsetMm: number;
  note?: string;
  /** Machine this was confirmed on, if any. */
  verifiedOn?: string;
  builtin?: boolean;
}

export const BUILTIN_MATERIALS: readonly Material[] = [
  { id: "paper", name: "Copy paper", speed: 3, pressure: 10, autoBladeDepth: 1, passes: 1, bladeOffsetMm: 0.9, verifiedOn: "Portrait 2", builtin: true },
  { id: "vinyl", name: "Adhesive vinyl", speed: 5, pressure: 9, autoBladeDepth: 2, passes: 1, bladeOffsetMm: 0.9, note: "Kiss cut: through the vinyl, not the backing.", verifiedOn: "Portrait 2", builtin: true },
  { id: "htv", name: "Heat-transfer vinyl (smooth)", speed: 5, pressure: 12, autoBladeDepth: 2, passes: 1, bladeOffsetMm: 0.9, note: "Shiny carrier side down, and turn Mirror on.", builtin: true },
  { id: "sticker", name: "Sticker paper", speed: 5, pressure: 12, autoBladeDepth: 1, passes: 1, bladeOffsetMm: 0.9, note: "Kiss cut: through the sticker, not the backing.", builtin: true },
  { id: "cardstock", name: "Cardstock (65 lb)", speed: 3, pressure: 20, autoBladeDepth: 3, passes: 1, bladeOffsetMm: 0.9, note: "Add a second pass if it doesn't release cleanly.", builtin: true },
];

/** Settings fields a material controls. */
export type MaterialSettings = Pick<Material, "speed" | "pressure" | "autoBladeDepth" | "passes" | "bladeOffsetMm">;

export function materialMatches(m: MaterialSettings, s: MaterialSettings): boolean {
  return m.speed === s.speed && m.pressure === s.pressure && m.autoBladeDepth === s.autoBladeDepth && m.passes === s.passes && m.bladeOffsetMm === s.bladeOffsetMm;
}
