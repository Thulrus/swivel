<script lang="ts">
  import { app } from "../state.svelte";
  import { jobCommands, planJob } from "../../core/job";

  const s = app.settings;
  const enabledCount = $derived(app.paths.filter((p) => p.enabled).length);
  const canCut = $derived(!!app.session && !app.busy && enabledCount > 0);

  async function run() {
    const session = app.session;
    if (!session) return;
    if (s.mode === "cut" && !confirm("Cut for real with the blade?")) return;
    try {
      const job = planJob(app.paths.filter((p) => p.enabled), $state.snapshot(app.settings), app.machine);
      job.warnings.forEach((w) => app.note(w, "err"));
      app.busy = true;
      app.progress = 0;
      const result = await session.runJob(jobCommands(job), (p) => (app.progress = p.totalBytes ? p.sentBytes / p.totalBytes : 0));
      app.note(`Job ${result.phase}`, result.phase === "done" ? "ok" : "err");
    } catch (e) {
      app.note(e instanceof Error ? e.message : String(e), "err");
    } finally {
      app.busy = false;
    }
  }
</script>

<div class="panel">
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

  <section>
    <h3>Paths</h3>
    {#if app.paths.length}
      {#each app.paths as p (p.id)}
        <label class="path"><input type="checkbox" bind:checked={p.enabled} /> {p.id} <span class="muted">{p.points.length} pts</span></label>
      {/each}
    {:else}
      <p class="muted">No paths yet.</p>
    {/if}
  </section>

  <div class="go">
    <button class="primary" class:danger={s.mode === "cut"} disabled={!canCut} onclick={run}>
      {s.mode === "cut" ? "Cut" : s.mode === "pen" ? "Draw" : "Trace"} {enabledCount} path{enabledCount === 1 ? "" : "s"}
    </button>
    {#if app.busy}
      <progress max="1" value={app.progress}></progress>
      <button class="danger" onclick={() => app.session?.cancel()}>Stop</button>
    {/if}
    {#if !app.session}<p class="muted small">Connect a cutter (or the simulator) to run jobs.</p>{/if}
  </div>
</div>

<style>
  .panel { padding: 14px 16px; }
  section { border-bottom: 1px solid var(--line); padding-bottom: 12px; margin-bottom: 12px; }
  h3 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.6px; color: var(--muted); margin: 0 0 8px; }
  .soon { text-transform: none; letter-spacing: 0; font-weight: 400; color: var(--accent-2); margin-left: 6px; }
  label { display: flex; justify-content: space-between; align-items: center; margin: 6px 0; gap: 8px; }
  label input[type="number"] { width: 100px; }
  select { width: 130px; }
  .seg { display: flex; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; }
  .seg label { flex: 1; justify-content: center; margin: 0; padding: 6px; cursor: pointer; }
  .seg label.on { background: var(--accent); color: #0b0d12; font-weight: 600; }
  .seg input { display: none; }
  .path { justify-content: flex-start; font-family: var(--mono); font-size: 12px; }
  .muted { color: var(--muted); }
  .small { font-size: 12px; }
  .go { display: flex; flex-direction: column; gap: 8px; }
  progress { width: 100%; accent-color: var(--accent); }
</style>
