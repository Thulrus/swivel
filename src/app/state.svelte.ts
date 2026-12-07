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
import { DEFAULT_SETTINGS, type CutSettings } from "../core/job";
import { MACHINES, type MachineProfile } from "../core/machines";
import type { CutterSession } from "../transport/session";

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
  settings = $state<CutSettings>({ ...DEFAULT_SETTINGS });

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
