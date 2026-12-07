/**
 * A connected cutter: handshake, status, and streaming a planned job with
 * progress and cancel. Works with any Transport.
 */

import { chunkAtEtx, Cmd, decodeStatus, decodeText, encode, Esc, type Command, type DeviceState } from "../core/gpgl";
import { findMachine, type MachineProfile } from "../core/machines";
import type { Transport } from "./types";

export interface JobProgress {
  sentBytes: number;
  totalBytes: number;
  phase: "sending" | "waiting" | "done" | "cancelled";
  /** Milliseconds since the job started. */
  elapsedMs: number;
}

export class CutterSession {
  readonly machine: MachineProfile | undefined;
  firmware: string | null = null;
  private cancelRequested = false;
  private busy = false;

  constructor(readonly transport: Transport) {
    this.machine = findMachine(transport.vendorId, transport.productId);
  }

  get isBusy() {
    return this.busy;
  }

  /**
   * ESC EOT (init) followed by the FG firmware query. Both reference drivers
   * do this; the FG round-trip is what completes initialisation.
   */
  async initialize(): Promise<string | null> {
    await this.transport.write(Esc.init);
    this.firmware = decodeText(await this.transport.query(encode([Cmd.firmwareVersion()]), 10_000));
    return this.firmware;
  }

  async status(): Promise<DeviceState> {
    return decodeStatus(await this.transport.query(Esc.status, 2000));
  }

  async firmwareVersion(): Promise<string | null> {
    return decodeText(await this.transport.query(encode([Cmd.firmwareVersion()]), 10_000));
  }

  /** Send arbitrary commands (raw console). Text gets ETX appended. */
  async sendRaw(commands: Command[]): Promise<void> {
    await this.transport.write(encode(commands));
  }

  /**
   * Poll status until the cutter stops moving. Long jobs are normal, so the
   * only time limit is a generous safety net. Status traffic is kept out of
   * the traffic log; `onPoll` reports progress instead.
   */
  async waitForReady(
    opts: { timeoutMs?: number; pollMs?: number; onPoll?: (state: DeviceState, polls: number) => void } = {},
  ): Promise<DeviceState> {
    const { timeoutMs = 4 * 60 * 60_000, pollMs = 500, onPoll } = opts;
    const deadline = Date.now() + timeoutMs;
    const traffic = this.transport.onTraffic;
    this.transport.onTraffic = undefined;
    try {
      let polls = 1;
      let unknownStreak = 0;
      let state = await this.status();
      onPoll?.(state, polls);
      while ((state === "moving" || state === "paused" || state === "unknown") && Date.now() < deadline) {
        if (this.cancelRequested) break;
        unknownStreak = state === "unknown" ? unknownStreak + 1 : 0;
        if (unknownStreak >= 5) throw new Error("Cutter stopped answering status queries.");
        await new Promise((r) => setTimeout(r, pollMs));
        state = await this.status();
        onPoll?.(state, ++polls);
      }
      if (state === "moving") throw new Error("Timed out waiting for the cutter to finish.");
      return state;
    } finally {
      this.transport.onTraffic = traffic;
    }
  }

  /**
   * Stream a job. Chunks are cut at command boundaries. USB flow control
   * makes each write wait until the cutter has buffer space.
   *
   * Cancel stops sending further chunks. Commands already buffered in the
   * cutter will still run; the cutter's own pause button is the hardware
   * stop.
   */
  async runJob(commands: Command[], onProgress?: (p: JobProgress) => void): Promise<JobProgress> {
    if (this.busy) throw new Error("A job is already running");
    this.busy = true;
    this.cancelRequested = false;
    const t0 = Date.now();
    const progress = (sentBytes: number, totalBytes: number, phase: JobProgress["phase"]): JobProgress => {
      const p = { sentBytes, totalBytes, phase, elapsedMs: Date.now() - t0 };
      onProgress?.(p);
      return p;
    };
    try {
      const state = await this.status();
      if (state === "unloaded") throw new Error("No media loaded. Load a mat or sheet with the cutter's load button first.");
      if (state === "moving") throw new Error("Cutter is busy.");

      await this.initialize();

      const bytes = encode(commands);
      const chunks = chunkAtEtx(bytes, 1024);
      let sent = 0;
      for (const chunk of chunks) {
        if (this.cancelRequested) {
          // Park the head so the machine ends in a sane state.
          await this.transport.write(encode([Cmd.home()]));
          return progress(sent, bytes.length, "cancelled");
        }
        await this.transport.write(chunk);
        sent += chunk.length;
        progress(sent, bytes.length, "sending");
      }
      progress(sent, bytes.length, "waiting");
      await this.waitForReady();
      return progress(sent, bytes.length, this.cancelRequested ? "cancelled" : "done");
    } finally {
      this.busy = false;
    }
  }

  cancel() {
    this.cancelRequested = true;
  }

  async close() {
    await this.transport.close();
  }
}
