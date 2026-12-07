import { describe, expect, it } from "vitest";
import { chunkAtEtx, Cmd, decodeStatus, describeBytes, encode, Esc, ETX } from "../src/core/gpgl";

describe("encode", () => {
  it("appends ETX to text commands and passes raw bytes through", () => {
    const bytes = encode([Esc.init, "FG", Cmd.speed(3)]);
    expect(Array.from(bytes)).toEqual([0x1b, 0x04, 0x46, 0x47, ETX, 0x21, 0x33, ETX]);
  });

  it("sends coordinates as y,x in 1/20 mm", () => {
    expect(Cmd.move(10, 25)).toBe("M500,200");
    expect(Cmd.draw(0.05, 0)).toBe("D0,1");
  });

  it("encodes the blade offset in machine units", () => {
    expect(Cmd.cutterOffset(0.9)).toBe("FC18");
    expect(Cmd.cutterOffset(0)).toBe("FC0");
  });
});

describe("chunkAtEtx", () => {
  it("never splits a command across chunks", () => {
    const cmds = Array.from({ length: 300 }, (_, i) => Cmd.draw(i, i));
    const bytes = encode(cmds);
    const chunks = chunkAtEtx(bytes, 64);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(64);
      expect(c[c.length - 1]).toBe(ETX);
    }
    expect(chunks.reduce((n, c) => n + c.length, 0)).toBe(bytes.length);
  });

  it("keeps an oversized single command whole", () => {
    const bytes = encode(["X".repeat(100)]);
    const chunks = chunkAtEtx(bytes, 16);
    expect(chunks).toHaveLength(1);
  });
});

describe("decodeStatus", () => {
  const enc = (s: string) => new TextEncoder().encode(s);
  it.each([
    ["0\x03", "ready"],
    ["    1\x03", "moving"],
    ["2\x03", "unloaded"],
    ["3\x03", "paused"],
    ["?\x03", "unknown"],
  ])("%j → %s", (raw, state) => expect(decodeStatus(enc(raw))).toBe(state));
  it("treats no reply as unknown", () => expect(decodeStatus(null)).toBe("unknown"));
});

it("describeBytes shows control characters", () => {
  expect(describeBytes(encode([Esc.status, "H"]))).toBe("␛\\x05H␃");
});
