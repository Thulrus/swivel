<script lang="ts">
  import { app } from "../state.svelte";
  import { jobCommands, planJob } from "../../core/job";

  const s = app.settings;
  const count = $derived(app.cutPaths.length);
  const canCut = $derived(!!app.session && !app.busy && count > 0);

  async function run() {
    const session = app.session;
    if (!session) return;
    if (s.mode === "cut" && !confirm(`Cut ${count} path${count === 1 ? "" : "s"} for real with the blade?`)) return;
    try {
      const job = planJob(app.cutPaths, $state.snapshot(app.settings), app.machine);
      job.warnings.forEach((w) => app.note(w, "warn"));
      app.busy = true;
      app.progress = 0;
      const result = await session.runJob(jobCommands(job), (p) => (app.progress = p.totalBytes ? p.sentBytes / p.totalBytes : 0));
      app.note(`Job ${result.phase} in ${(result.elapsedMs / 1000).toFixed(1)} s`, result.phase === "done" ? "ok" : "err");
    } catch (e) {
      app.note(e instanceof Error ? e.message : String(e), "err");
    } finally {
      app.busy = false;
    }
  }
</script>

<section>
  <h3>Mode</h3>
  <div class="seg">
    <label class:on={s.mode === "move-only"}><input type="radio" bind:group={s.mode} value="move-only" />Trace</label>
    <label class:on={s.mode === "pen"}><input type="radio" bind:group={s.mode} value="pen" />Pen</label>
    <label class:on={s.mode === "cut"}><input type="radio" bind:group={s.mode} value="cut" />Cut</label>
  </div>
</section>

<section>
  <h3>Material <span class="soon">presets coming soon</span></h3>
  <label>Speed <input type="number" min="1" max={app.machine.speedMax} bind:value={s.speed} /></label>
  <label>Force <input type="number" min="1" max={app.machine.pressureMax} bind:value={s.pressure} /></label>
  <label>Passes <input type="number" min="1" max="5" bind:value={s.passes} /></label>
  <label>Blade offset (mm) <input type="number" min="0" max="2.3" step="0.05" bind:value={s.bladeOffsetMm} /></label>
  {#if app.machine.autoBlade}
    <label>
      AutoBlade depth
      <select value={s.autoBladeDepth ?? ""} onchange={(e) => (s.autoBladeDepth = e.currentTarget.value === "" ? null : Number(e.currentTarget.value))}>
        <option value="">Don't change</option>
        {#each Array.from({ length: 11 }, (_, i) => i) as n (n)}<option value={n}>{n}</option>{/each}
      </select>
    </label>
  {/if}
</section>

<section>
  <h3>Media</h3>
  <label>Width (mm) <input type="number" min="50" max={app.machine.widthMm} bind:value={s.areaWidthMm} /></label>
  <label>Length (mm) <input type="number" min="50" max={app.machine.maxLengthMm} bind:value={s.areaHeightMm} /></label>
  <label>When done
    <select bind:value={s.endPosition}>
      <option value="home">Return home</option>
      <option value="below">Feed past job</option>
    </select>
  </label>
</section>

<div class="go">
  <button class="primary" class:danger={s.mode === "cut"} disabled={!canCut} onclick={run}>
    {s.mode === "cut" ? "Cut" : s.mode === "pen" ? "Draw" : "Trace"} {count} path{count === 1 ? "" : "s"}
  </button>
  {#if app.busy}
    <progress max="1" value={app.progress}></progress>
    <button class="danger" onclick={() => app.session?.cancel()}>Stop</button>
  {/if}
  {#if !app.session}<p class="muted small">Connect a cutter (or the simulator) to run jobs.</p>{/if}
</div>

<style>
  .soon { text-transform: none; letter-spacing: 0; font-weight: 400; color: var(--accent-2); margin-left: 6px; }
  .seg { display: flex; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; }
  .seg label { flex: 1; justify-content: center; margin: 0; padding: 6px; cursor: pointer; }
  .seg label.on { background: var(--accent); color: #0b0d12; font-weight: 600; }
  .seg input { display: none; }
  .go {
    display: flex; flex-direction: column; gap: 8px; position: sticky; bottom: 0;
    background: var(--panel); padding: 12px 0 14px; border-top: 1px solid var(--line);
  }
  .go .primary { padding: 10px; font-size: 15px; }
  progress { width: 100%; accent-color: var(--accent); }
</style>
