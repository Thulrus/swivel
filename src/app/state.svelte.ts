/**
 * App-wide reactive state (Svelte 5 runes).
 *
 * Kept deliberately flat for now. When the document model grows (layers,
 * undo/redo, multiple designs), this becomes a proper store module and
 * persists to IndexedDB.
 */

import { DEFAULT_SETTINGS, type CutSettings } from "../core/job";
import { MACHINES, type MachineProfile } from "../core/machines";
import type { CutPath } from "../core/geometry/types";
import type { CutterSession } from "../transport/session";

export interface LogEntry {
  time: Date;
  text: string;
  level: "info" | "ok" | "err";
}

class AppState {
  session = $state<CutterSession | null>(null);
  /** Profile used for layout/preview when nothing is connected. */
  offlineMachine = $state<MachineProfile>(MACHINES.find((m) => m.id === "portrait2")!);
  settings = $state<CutSettings>({ ...DEFAULT_SETTINGS });
  paths = $state<CutPath[]>([]);
  selection = $state<Set<string>>(new Set());
  busy = $state(false);
  progress = $state(0);
  log = $state<LogEntry[]>([]);

  get machine(): MachineProfile {
    return this.session?.machine ?? this.offlineMachine;
  }

  note(text: string, level: LogEntry["level"] = "info") {
    this.log = [...this.log.slice(-199), { time: new Date(), text, level }];
  }
}

export const app = new AppState();
