/**
 * GP-GL (Graphtec) command builders and byte encoding.
 *
 * A command is ASCII text terminated by ETX (0x03). Escape sequences
 * (ESC + one byte) are not ETX-terminated. Coordinates are in Silhouette
 * units (20/mm) and are sent as **y,x**: y runs along the feed direction
 * (towards you as the media comes out), x across the carriage.
 */

import { mmToSu } from "./units";

export const ETX = 0x03;
export const ESC = 0x1b;

/** Escape sequences (sent raw, no ETX). */
export const Esc = {
  /** Initialise the device. */
  init: Uint8Array.of(ESC, 0x04),
  /** Query status. Response: "0" ready, "1" moving, "2" no media, "3" paused. */
  status: Uint8Array.of(ESC, 0x05),
  /** Query loaded tools (Cameo 4+). */
  toolSetup: Uint8Array.of(ESC, 0x15),
} as const;

/** Text commands (without the trailing ETX). */
export const Cmd = {
  firmwareVersion: () => "FG",
  media: (code: number) => `FW${code}`,
  speed: (n: number) => `!${n}`,
  pressure: (n: number) => `FX${n}`,
  /** Blade (cutter) offset in mm. The firmware does corner compensation. 0 for pens. */
  cutterOffset: (mm: number) => `FC${mmToSu(mm)}`,
  selectTool: (holder: number) => `J${holder}`,
  autoBladeDepth: (depth: number, holder = 1) => `TF${depth},${holder}`,
  /** Track enhancing: FY0 = on, FY1 = off. */
  trackEnhancing: (on: boolean) => (on ? "FY0" : "FY1"),
  orientationReset: () => "FN0",
  /** TB50,0 portrait, TB50,1 landscape. */
  orientation: (landscape: boolean) => `TB50,${landscape ? 1 : 0}`,
  /** FE0,0: don't lift between paths. FE1,0: lift at sharp corners. */
  liftMode: (lift: boolean) => `FE${lift ? 1 : 0},0`,
  sharpenCorners: (start: number, end: number) => `FF${start},${end},0`,
  /** Upper-left of the cutting area (mm). */
  upperLeft: (yMm: number, xMm: number) => `\\${mmToSu(yMm)},${mmToSu(xMm)}`,
  /** Lower-right of the cutting area (mm). */
  lowerRight: (yMm: number, xMm: number) => `Z${mmToSu(yMm)},${mmToSu(xMm)}`,
  lineType: (n: number) => `L${n}`,
  /** Move with tool up, absolute (mm). */
  move: (xMm: number, yMm: number) => `M${mmToSu(yMm)},${mmToSu(xMm)}`,
  /** Move with tool down, absolute (mm). */
  draw: (xMm: number, yMm: number) => `D${mmToSu(yMm)},${mmToSu(xMm)}`,
  home: () => "H",
  /** Set origin at the current position (used after feeding past a job). */
  setOrigin: () => "SO0",
} as const;

const encoder = new TextEncoder();

/** One unit of output: a text command (gets ETX appended) or raw bytes. */
export type Command = string | Uint8Array;

/** Encode a list of commands into the exact bytes sent over USB. */
export function encode(commands: readonly Command[]): Uint8Array {
  const parts = commands.map((c) => {
    if (typeof c !== "string") return c;
    const text = encoder.encode(c);
    const out = new Uint8Array(text.length + 1);
    out.set(text);
    out[text.length] = ETX;
    return out;
  });
  const total = parts.reduce((n, p) => n + p.length, 0);
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    bytes.set(p, offset);
    offset += p.length;
  }
  return bytes;
}

/**
 * Split a byte stream into chunks of at most `max` bytes, cutting only
 * right after an ETX so that no command is split across two USB transfers.
 * A single command longer than `max` becomes its own oversized chunk.
 */
export function chunkAtEtx(bytes: Uint8Array, max = 1024): Uint8Array[] {
  const chunks: Uint8Array[] = [];
  let start = 0;
  while (start < bytes.length) {
    let end = Math.min(start + max, bytes.length);
    if (end < bytes.length) {
      let cut = -1;
      for (let i = end - 1; i >= start; i--) {
        if (bytes[i] === ETX) {
          cut = i + 1;
          break;
        }
      }
      if (cut === -1) {
        // No ETX inside the window: extend to the next one.
        const next = bytes.indexOf(ETX, end);
        cut = next === -1 ? bytes.length : next + 1;
      }
      end = cut;
    }
    chunks.push(bytes.subarray(start, end));
    start = end;
  }
  return chunks;
}

/** Human-readable rendering of bytes for logs: ETX → "␃", ESC → "␛", other control chars as \xNN. */
export function describeBytes(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) {
    if (b === ETX) s += "␃";
    else if (b === ESC) s += "␛";
    else if (b < 0x20 || b > 0x7e) s += `\\x${b.toString(16).padStart(2, "0")}`;
    else s += String.fromCharCode(b);
  }
  return s;
}

export type DeviceState = "ready" | "moving" | "unloaded" | "paused" | "unknown";

export function decodeStatus(response: Uint8Array | null): DeviceState {
  if (!response) return "unknown";
  const text = new TextDecoder().decode(response).replace(/\x03$/, "").trim();
  switch (text) {
    case "0":
      return "ready";
    case "1":
      return "moving";
    case "2":
      return "unloaded";
    case "3":
      return "paused";
    default:
      return "unknown";
  }
}

export function decodeText(response: Uint8Array | null): string | null {
  if (!response) return null;
  return new TextDecoder().decode(response).replace(/\x03$/, "").trim();
}
