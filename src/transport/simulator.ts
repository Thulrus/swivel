/**
 * A fake cutter. It parses the GP-GL stream back into motion so the UI can
 * preview a job, and it answers queries so the whole app can be developed
 * and tested without hardware.
 *
 * Because the preview is drawn from the *encoded bytes*, what you see is
 * exactly what would be sent to a real machine.
 */

import { ESC, ETX } from "../core/gpgl";
import { GRAPHTEC_VENDOR_ID } from "../core/machines";
import { suToMm } from "../core/units";
import type { Transport } from "./types";

export interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** true = tool down (cutting/drawing), false = travel. */
  down: boolean;
}

export interface ParsedStream {
  segments: Segment[];
  /** Every command in order, decoded to text (escapes shown as ␛+hex). */
  commands: string[];
  /** Last value seen for settings commands like "!" (speed) and "FX" (force). */
  settings: Record<string, string>;
  unknown: string[];
}

const KNOWN_PREFIXES = ["FW", "FX", "FC", "FY", "FN", "FE", "FF", "FG", "TB", "TF", "SO", "!", "\\", "Z", "L", "J", "M", "D", "H"];

/** Parse an encoded GP-GL byte stream into motion and settings. Coordinates in mm. */
export function parseStream(bytes: Uint8Array): ParsedStream {
  const out: ParsedStream = { segments: [], commands: [], settings: {}, unknown: [] };
  let x = 0;
  let y = 0;
  let i = 0;
  const td = new TextDecoder();
  while (i < bytes.length) {
    if (bytes[i] === ESC) {
      out.commands.push(`␛${(bytes[i + 1] ?? 0).toString(16).padStart(2, "0")}`);
      i += 2;
      continue;
    }
    let end = bytes.indexOf(ETX, i);
    if (end === -1) end = bytes.length;
    const cmd = td.decode(bytes.subarray(i, end));
    i = end + 1;
    out.commands.push(cmd);

    const op = cmd[0];
    if (op === "M" || op === "D") {
      const [ys, xs] = cmd.slice(1).split(",");
      const nx = suToMm(Number(xs));
      const ny = suToMm(Number(ys));
      out.segments.push({ x1: x, y1: y, x2: nx, y2: ny, down: op === "D" });
      x = nx;
      y = ny;
    } else if (op === "H") {
      out.segments.push({ x1: x, y1: y, x2: 0, y2: 0, down: false });
      x = 0;
      y = 0;
    } else {
      const prefix = KNOWN_PREFIXES.find((p) => cmd.startsWith(p));
      if (prefix) out.settings[prefix] = cmd.slice(prefix.length);
      else if (cmd.length) out.unknown.push(cmd);
    }
  }
  return out;
}

/** Totals for a parsed job: cut length, travel length, rough time estimate. */
export function streamStats(p: ParsedStream, mmPerSecond = 100) {
  let cut = 0;
  let travel = 0;
  for (const s of p.segments) {
    const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
    if (s.down) cut += len;
    else travel += len;
  }
  return { cutMm: cut, travelMm: travel, seconds: (cut + travel) / mmPerSecond };
}

export class SimulatorTransport implements Transport {
  readonly kind = "simulator" as const;
  readonly vendorId = GRAPHTEC_VENDOR_ID;
  readonly productName = "Simulated cutter";
  onTraffic?: (dir: "tx" | "rx", bytes: Uint8Array) => void;
  onDisconnect?: () => void;

  /** Everything ever written, for inspection. */
  readonly sent: Uint8Array[] = [];
  state: "0" | "1" | "2" | "3" = "0";

  constructor(
    readonly productId = 0x1132,
    private readonly latencyMs = 5,
  ) {}

  async write(bytes: Uint8Array): Promise<void> {
    this.onTraffic?.("tx", bytes);
    this.sent.push(bytes.slice());
    await delay(this.latencyMs);
  }

  async query(bytes: Uint8Array, _timeoutMs?: number): Promise<Uint8Array | null> {
    await this.write(bytes);
    const reply = this.reply(bytes);
    if (reply) this.onTraffic?.("rx", reply);
    return reply;
  }

  async close(): Promise<void> {}

  private reply(bytes: Uint8Array): Uint8Array | null {
    const enc = new TextEncoder();
    if (bytes[0] === ESC && bytes[1] === 0x05) return enc.encode(`${this.state}\x03`);
    const text = new TextDecoder().decode(bytes);
    if (text.startsWith("FG")) return enc.encode("Swivel Simulator V1.00    \x03");
    return null;
  }
}

function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}
