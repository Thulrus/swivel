<script lang="ts">
  import { app } from "../state.svelte";
  import { jobCommands, planJob } from "../../core/job";
  import { findFreeSpot } from "../../core/freeSpot";
  import { boundsOf, type Polyline } from "../../core/geometry/types";
  import { testPattern } from "../../core/testPattern";

  const s = app.settings;
  const count = $derived(app.cutPaths.length);
  const canCut = $derived(!!app.session && !app.busy && count > 0);
  const verb = $derived(s.mode === "cut" ? "Cut" : s.mode === "pen" ? "Draw" : "Trace");

  async function runPaths(paths: readonly Polyline[], what: string) {
    const session = app.session;
    if (!session) return;
    if (s.mode === "cut" && !confirm(`${what}: cut for real with the blade?`)) return;
    try {
      const job = planJob(paths, $state.snapshot(app.settings), app.machine);
      job.warnings.forEach((w) => app.note(w, "warn"));
      app.busy = true;
      app.progress = 0;
      const result = await session.runJob(jobCommands(job), (p) => (app.progress = p.totalBytes ? p.sentBytes / p.totalBytes : 0));
      app.note(`${what}: ${result.phase} in ${(result.elapsedMs / 1000).toFixed(1)} s`, result.phase === "done" ? "ok" : "err");
    } catch (e) {
      app.note(e instanceof Error ? e.message : String(e), "err");
    } finally {
      app.busy = false;
    }
  }

  const run = () => runPaths(app.processed.paths, `${count} path${count === 1 ? "" : "s"}`);

  /** Cut the small calibration pattern somewhere it won't touch the design. */
  function testCut() {
    const size = 15;
    const occupied = app.world.map((p) => boundsOf([p])!);
    const spot = findFreeSpot(occupied, { width: size, height: size }, { width: s.areaWidthMm, height: s.areaHeightMm });
    if (!spot) return app.note("No free space on the mat for a test cut", "warn");
    app.note(`Test cut at ${spot.x}, ${spot.y} mm`);
    void runPaths(testPattern(size, spot.x, spot.y), "Test cut");
  }

  // ---------- material presets ----------
  function onPreset(id: string) {
    const m = app.materials.find((x) => x.id === id);
    if (m) app.applyMaterial(m);
  }
  function savePreset() {
    const name = prompt("Name for this material preset:", app.activeMaterial?.builtin ? "" : (app.activeMaterial?.name ?? ""));
    if (!name?.trim()) return;
    const m = app.saveMaterial(name.trim());
    app.note(`Saved preset "${m.name}"`, "ok");
  }
  function deletePreset() {
    const m = app.activeMaterial;
    if (m && !m.builtin && confirm(`Delete preset "${m.name}"?`)) app.deleteMaterial(m.id);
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
  <h3>Material</h3>
  <div class="preset">
    <select value={app.activeMaterial?.id ?? ""} onchange={(e) => onPreset(e.currentTarget.value)} aria-label="Material preset">
      <option value="" disabled>Custom settings</option>
      <optgroup label="Starting points">
        {#each app.materials.filter((m) => m.builtin) as m (m.id)}<option value={m.id}>{m.name}{m.verifiedOn ? " ✓" : ""}</option>{/each}
      </optgroup>
      {#if app.customMaterials.length}
        <optgroup label="My presets">
          {#each app.customMaterials as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
        </optgroup>
      {/if}
    </select>
    <button onclick={savePreset} title="Save the current settings as a preset">Save…</button>
    {#if app.activeMaterial && !app.activeMaterial.builtin}
      <button class="danger" onclick={deletePreset} title="Delete this preset">✕</button>
    {/if}
  </div>
  {#if app.activeMaterial?.verifiedOn}
    <p class="tip ok">✓ Verified on a {app.activeMaterial.verifiedOn}</p>
  {:else if app.activeMaterial?.builtin}
    <p class="tip">Starting point. Do a test cut first.</p>
  {/if}
  {#if app.activeMaterial?.note}<p class="tip">{app.activeMaterial.note}</p>{/if}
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
  <div class="go-row">
    <button class="primary" class:danger={s.mode === "cut"} disabled={!canCut || !!app.planError} onclick={run}>
      {verb} {count} path{count === 1 ? "" : "s"}
    </button>
    <button class="test" disabled={!app.session || app.busy} onclick={testCut} title="{verb} a 15 mm test pattern in a free spot with these settings">
      Test
    </button>
  </div>
  {#if app.busy}
    <progress max="1" value={app.progress}></progress>
    <button class="danger" onclick={() => app.session?.cancel()}>Stop</button>
  {/if}
  {#if !app.session}<p class="muted small">Connect a cutter (or the simulator) to run jobs.</p>{/if}
</div>

<style>
  .preset { display: flex; gap: 6px; margin-bottom: 6px; }
  .preset select { flex: 1; width: auto; }
  .preset button { padding: 4px 9px; font-size: 12px; }
  .tip { font-size: 12px; color: var(--muted); margin: 4px 0; }
  .tip.ok { color: var(--ok); }
  .go-row { display: flex; gap: 8px; }
  .go-row .primary { flex: 1; }
  .test { padding: 10px 12px; }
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
