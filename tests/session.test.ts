import { describe, expect, it } from "vitest";
import { encode } from "../src/core/gpgl";
import { DEFAULT_SETTINGS, jobCommands, planJob } from "../src/core/job";
import { MACHINES } from "../src/core/machines";
import { testPattern } from "../src/core/testPattern";
import { CutterSession } from "../src/transport/session";
import { parseStream, SimulatorTransport } from "../src/transport/simulator";

const portrait2 = MACHINES.find((m) => m.id === "portrait2")!;

describe("CutterSession with the simulator", () => {
  it("recognises the machine from its USB ID", () => {
    expect(new CutterSession(new SimulatorTransport(0x1132)).machine?.id).toBe("portrait2");
  });

  it("initialises with ESC EOT then FG, then streams the whole job", async () => {
    const sim = new SimulatorTransport(0x1132, 0);
    const session = new CutterSession(sim);
    const cmds = jobCommands(planJob(testPattern(25, 10, 10), { ...DEFAULT_SETTINGS }, portrait2));
    const result = await session.runJob(cmds);
    expect(result.phase).toBe("done");

    const all = new Uint8Array(sim.sent.flatMap((b) => Array.from(b)));
    const parsed = parseStream(all);
    // status query, init, FG, ...job..., final status query
    expect(parsed.commands.slice(0, 3)).toEqual(["␛05", "␛04", "FG"]);
    const expected = encode(cmds);
    const jobBytes = all.subarray(all.length - expected.length - 2, all.length - 2);
    expect(Array.from(jobBytes)).toEqual(Array.from(expected));
  });

  it("refuses to start without media", async () => {
    const sim = new SimulatorTransport(0x1132, 0);
    sim.state = "2";
    await expect(new CutterSession(sim).runJob(["H"])).rejects.toThrow(/No media/);
  });
});

describe("waitForReady", () => {
  it("keeps polling while moving and doesn't log the polls", async () => {
    const sim = new SimulatorTransport(0x1132, 0);
    const logged: string[] = [];
    sim.onTraffic = (dir) => logged.push(dir);
    sim.state = "1";
    const session = new CutterSession(sim);
    let polls = 0;
    const done = session.waitForReady({
      pollMs: 1,
      onPoll: (_s, n) => {
        polls = n;
        if (n === 5) sim.state = "0";
      },
    });
    await expect(done).resolves.toBe("ready");
    expect(polls).toBe(6); // poll 5 still saw "moving"; poll 6 sees "ready"
    expect(logged).toHaveLength(0);
    expect(sim.onTraffic).toBeDefined(); // restored afterwards
  });

  it("gives up when the cutter stops answering", async () => {
    const sim = new SimulatorTransport(0x1132, 0);
    sim.query = async () => null;
    await expect(new CutterSession(sim).waitForReady({ pollMs: 1 })).rejects.toThrow(/stopped answering/);
  });
});
