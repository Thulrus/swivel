<script lang="ts">
  import { app } from "../state.svelte";
  import { encode } from "../../core/gpgl";
  import { jobCommands, planJob } from "../../core/job";
  import { parseStream } from "../../transport/simulator";

  // The preview is drawn from the exact bytes that would be sent.
  const preview = $derived.by(() => {
    try {
      const enabled = app.paths.filter((p) => p.enabled);
      if (!enabled.length) return { segments: [], error: null };
      const job = planJob(enabled, app.settings, app.machine);
      return { segments: parseStream(encode(jobCommands(job))).segments, error: null };
    } catch (e) {
      return { segments: [], error: e instanceof Error ? e.message : String(e) };
    }
  });

  const w = $derived(app.settings.areaWidthMm);
  const h = $derived(app.settings.areaHeightMm);
  const xs = $derived(Array.from({ length: Math.floor(w / 10) }, (_, i) => (i + 1) * 10));
  const ys = $derived(Array.from({ length: Math.floor(h / 10) }, (_, i) => (i + 1) * 10));
</script>

<div class="wrap">
  <svg viewBox="-10 -10 {w + 20} {h + 20}" preserveAspectRatio="xMidYMid meet">
    <rect class="mat" x="0" y="0" width={w} height={h} rx="1" />
    {#each xs as x (x)}<line class:major={x % 50 === 0} class="grid" x1={x} y1="0" x2={x} y2={h} />{/each}
    {#each ys as y (y)}<line class:major={y % 50 === 0} class="grid" x1="0" y1={y} x2={w} y2={y} />{/each}
    <circle class="origin" cx="0" cy="0" r="2.5" />
    {#each preview.segments as s, i (i)}
      <line class={s.down ? "cut" : "travel"} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} />
    {/each}
  </svg>
  {#if !app.paths.length}
    <div class="empty">
      <p><b>Nothing on the mat yet.</b></p>
      <p>Add the test pattern from the toolbar. SVG import, text and shapes are next on the roadmap.</p>
    </div>
  {/if}
  {#if preview.error}<div class="error">{preview.error}</div>{/if}
</div>

<style>
  .wrap { position: absolute; inset: 0; padding: 20px; }
  svg { width: 100%; height: 100%; }
  .mat { fill: var(--mat); stroke: var(--line); stroke-width: 0.6; }
  .grid { stroke: #2a303c; stroke-width: 0.2; }
  .grid.major { stroke: #353c4a; stroke-width: 0.4; }
  .origin { fill: var(--accent); }
  .cut { stroke: var(--cut); stroke-width: 0.7; stroke-linecap: round; }
  .travel { stroke: var(--travel); stroke-width: 0.35; stroke-dasharray: 1.5 1.5; }
  .empty {
    position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
    text-align: center; color: var(--muted); background: color-mix(in srgb, var(--panel) 85%, transparent);
    border: 1px dashed var(--line); border-radius: var(--radius); padding: 16px 24px; max-width: 360px;
  }
  .empty p { margin: 4px 0; }
  .error {
    position: absolute; left: 20px; right: 20px; bottom: 20px; color: var(--err);
    background: var(--panel); border: 1px solid var(--err); border-radius: 8px; padding: 8px 12px; white-space: pre-wrap;
  }
</style>
