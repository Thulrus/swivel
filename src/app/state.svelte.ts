/**
 * App-wide reactive state (Svelte 5 runes).
 *
 * Geometry lives in `designs` as immutable data ($state.raw), and every
 * layout change replaces the design object. Which paths will be cut is
 * tracked separately in `excluded`, so toggling a path never copies
 * geometry. Undo/redo and IndexedDB persistence will hang off this module.
 */

import { SvelteSet } from "svelte/reactivity";
import { createDesign, worldPaths, type Design } from "../core/design";
import { importSvg, type SvgImportOptions } from "../core/geometry/svgImport";
import { boundsOf, type CutPath } from "../core/geometry/types";
import { encode } from "../core/gpgl";
import { DEFAULT_SETTINGS, jobCommands, planJob, type CutSettings } from "../core/job";
import { parseStream, streamStats, type Segment } from "../transport/simulator";
import { MACHINES, type MachineProfile } from "../core/machines";
import { BUILTIN_MATERIALS, materialMatches, type Material } from "../core/materials";
import { DEFAULT_PROCESS, processPaths, type ProcessOptions, type ProcessResult } from "../core/pipeline";
import type { CutterSession } from "../transport/session";

// ---------- persistence (localStorage; designs aren't persisted yet) ----------
const KEYS = { settings: "swivel.settings.v1", process: "swivel.process.v1", materials: "swivel.materials.v1" } as const;

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    // Merge so new fields added in later versions get their defaults.
    return Array.isArray(fallback) ? (parsed as T) : { ...fallback, ...parsed };
  } catch {
    return fallback;
  }
}
function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode or quota: settings just won't persist */
  }
}

export interface LogEntry {
  id: number;
  time: Date;
  text: string;
  level: "info" | "ok" | "warn" | "err";
}

/** A placed path plus the design it belongs to. */
export type WorldPath = CutPath & { designId: string };

let logId = 0;

class AppState {
  session = $state<CutterSession | null>(null);
  /** Profile used for layout/preview when nothing is connected. */
  offlineMachine = $state<MachineProfile>(MACHINES.find((m) => m.id === "portrait2")!);
  settings = $state<CutSettings>(load(KEYS.settings, { ...DEFAULT_SETTINGS }));
  process = $state<ProcessOptions>(load(KEYS.process, structuredClone(DEFAULT_PROCESS)));
  customMaterials = $state<Material[]>(load(KEYS.materials, [] as Material[]));

  designs = $state.raw<Design[]>([]);
  /** Ids of paths the user has excluded from cutting. */
  excluded = new SvelteSet<string>();
  /** Design being moved / edited. */
  activeDesignId = $state<string | null>(null);

  busy = $state(false);
  progress = $state(0);
  log = $state<LogEntry[]>([]);

  /** All placed paths, in mat mm. */
  world = $derived<WorldPath[]>(this.designs.flatMap((d) => worldPaths(d).map((p) => ({ ...p, designId: d.id }))));

  /** Paths that will be cut, with `enabled` reflecting the exclusions. */
  cutPaths = $derived<WorldPath[]>(this.world.filter((p) => !this.excluded.has(p.id)));

  /** True while the user is dragging; the (costly) pipeline waits until they let go. */
  interacting = $state(false);
  /** cutPaths as of the last time the user wasn't dragging. */
  private pipelineInput = $state.raw<WorldPath[]>([]);

  /** Cut paths after ordering, tabs, overcut and weed border: exactly what gets planned. */
  processed = $derived<ProcessResult>(
    processPaths(this.pipelineInput, this.process, { width: this.settings.areaWidthMm, height: this.settings.areaHeightMm }),
  );

  /**
   * Preview plan, parsed back from the encoded bytes. In Trace mode every move
   * is tool-up, so the preview plans as if drawing to keep travel distinguishable.
   */
  plan = $derived.by<{ segments: Segment[]; error: string | null; cutMm: number; travelMm: number }>(() => {
    const paths = this.processed.paths;
    if (!paths.length) return { segments: [], error: null, cutMm: 0, travelMm: 0 };
    try {
      const settings = this.settings.mode === "move-only" ? { ...this.settings, mode: "pen" as const } : this.settings;
      const parsed = parseStream(encode(jobCommands(planJob(paths, settings, this.machine))));
      const st = streamStats(parsed);
      return { segments: parsed.segments, error: null, cutMm: st.cutMm, travelMm: st.travelMm };
    } catch (e) {
      return { segments: [], error: e instanceof Error ? e.message : String(e), cutMm: 0, travelMm: 0 };
    }
  });

  get planError(): string | null {
    return this.plan.error;
  }

  materials = $derived<Material[]>([...BUILTIN_MATERIALS, ...this.customMaterials]);
  /** The preset matching the current settings, if any. */
  activeMaterial = $derived<Material | undefined>(this.materials.find((m) => materialMatches(m, this.settings)));

  constructor() {
    $effect.root(() => {
      $effect(() => {
        const paths = this.cutPaths;
        if (!this.interacting) this.pipelineInput = paths;
      });
      $effect(() => save(KEYS.settings, $state.snapshot(this.settings)));
      $effect(() => save(KEYS.process, $state.snapshot(this.process)));
      $effect(() => save(KEYS.materials, $state.snapshot(this.customMaterials)));
    });
  }

  // ---------- materials ----------

  applyMaterial(m: Material) {
    Object.assign(this.settings, {
      speed: m.speed,
      pressure: m.pressure,
      autoBladeDepth: m.autoBladeDepth,
      passes: m.passes,
      bladeOffsetMm: m.bladeOffsetMm,
    });
  }

  saveMaterial(name: string) {
    const s = this.settings;
    const m: Material = {
      id: `custom-${Date.now().toString(36)}`,
      name,
      speed: s.speed,
      pressure: s.pressure,
      autoBladeDepth: s.autoBladeDepth,
      passes: s.passes,
      bladeOffsetMm: s.bladeOffsetMm,
    };
    this.customMaterials = [...this.customMaterials.filter((x) => x.name !== name), m];
    return m;
  }

  deleteMaterial(id: string) {
    this.customMaterials = this.customMaterials.filter((m) => m.id !== id);
  }

  get machine(): MachineProfile {
    return this.session?.machine ?? this.offlineMachine;
  }

  get activeDesign(): Design | undefined {
    return this.designs.find((d) => d.id === this.activeDesignId);
  }

  note(text: string, level: LogEntry["level"] = "info") {
    this.log = [...this.log.slice(-199), { id: ++logId, time: new Date(), text, level }];
  }

  // ---------- designs ----------

  addDesign(d: Design) {
    this.designs = [...this.designs, d];
    this.activeDesignId = d.id;
  }

  updateDesign(id: string, patch: Partial<Omit<Design, "id" | "paths">>) {
    this.designs = this.designs.map((d) => (d.id === id ? { ...d, ...patch } : d));
  }

  removeDesign(id: string) {
    const d = this.designs.find((x) => x.id === id);
    d?.paths.forEach((p) => this.excluded.delete(p.id));
    this.designs = this.designs.filter((x) => x.id !== id);
    if (this.activeDesignId === id) this.activeDesignId = null;
  }

  /** Import an SVG file and place it on the mat. */
  importSvgText(name: string, text: string, opts: SvgImportOptions = {}) {
    let result;
    try {
      result = importSvg(text, opts);
    } catch (e) {
      this.note(`${name}: ${e instanceof Error ? e.message : e}`, "err");
      return;
    }
    for (const w of result.warnings) this.note(`${name}: ${w}`, "warn");
    if (!result.paths.length) return;

    // Keep the SVG's own page position if the design fits on the mat that way,
    // so artwork laid out on an 8×12 in page lands exactly where it was drawn.
    const b = boundsOf(result.paths)!;
    const fits = b.minX >= 0 && b.minY >= 0 && b.maxX <= this.settings.areaWidthMm && b.maxY <= this.settings.areaHeightMm;
    const design = createDesign(name.replace(/\.svg$/i, ""), result.paths, fits ? undefined : { x: 10, y: 10 });
    this.addDesign(design);
    const size = `${design.width.toFixed(1)} × ${design.height.toFixed(1)} mm`;
    const how = result.generator === "illustrator" && !opts.fallbackDpi ? " (Illustrator file: 72 px/in)" : "";
    this.note(`Imported ${name}: ${result.paths.length} paths, ${size}${how}`, "ok");
    if (design.width > this.settings.areaWidthMm || design.height > this.settings.areaHeightMm) {
      this.note(`${name} is larger than the mat (${size}). Scale it down in the Designs panel.`, "warn");
    }
  }

  // ---------- cut selection ----------

  isEnabled(pathId: string) {
    return !this.excluded.has(pathId);
  }

  togglePath(pathId: string) {
    if (this.excluded.has(pathId)) this.excluded.delete(pathId);
    else this.excluded.add(pathId);
  }

  setEnabled(ids: Iterable<string>, enabled: boolean) {
    for (const id of ids) {
      if (enabled) this.excluded.delete(id);
      else this.excluded.add(id);
    }
  }

  /** Enable exactly `ids`, disable everything else. */
  cutOnly(ids: Iterable<string>) {
    const keep = new Set(ids);
    for (const p of this.world) {
      if (keep.has(p.id)) this.excluded.delete(p.id);
      else this.excluded.add(p.id);
    }
  }
}

export const app = new AppState();
