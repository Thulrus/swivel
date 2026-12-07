<script lang="ts">
  import { app } from "../state.svelte";
  import { placedSize } from "../../core/design";

  const d = $derived(app.activeDesign);
  const size = $derived(d ? placedSize(d) : null);
  const r1 = (n: number) => Math.round(n * 10) / 10;

  function setNum(key: "x" | "y", v: string) {
    const n = Number(v);
    if (d && Number.isFinite(n)) app.updateDesign(d.id, { [key]: n });
  }
  /** Set placed width or height (mm), keeping proportions. */
  function setSize(which: "width" | "height", v: string) {
    const n = Number(v);
    if (!d || !size || !(n > 0) || size[which] === 0) return;
    app.updateDesign(d.id, { scale: d.scale * (n / size[which]) });
  }
  function setScalePct(v: string) {
    const n = Number(v);
    if (d && n > 0) app.updateDesign(d.id, { scale: n / 100 });
  }
  function rotateBy(deg: number) {
    if (d) app.updateDesign(d.id, { rotation: (((d.rotation + deg) % 360) + 360) % 360 });
  }
  function center() {
    if (!d || !size) return;
    app.updateDesign(d.id, { x: r1((app.settings.areaWidthMm - size.width) / 2), y: r1((app.settings.areaHeightMm - size.height) / 2) });
  }
</script>

<section>
  <h3>Designs</h3>
  {#if !app.designs.length}
    <p class="muted">Nothing imported yet.</p>
  {:else}
    <ul class="list">
      {#each app.designs as x (x.id)}
        <li>
          <button class="item" class:active={x.id === app.activeDesignId} onclick={() => (app.activeDesignId = x.id)}>
            <span class="name">{x.name}</span>
            <span class="muted small">{x.paths.length} paths</span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}

  {#if d && size}
    <div class="props">
      <label>X <input type="number" step="0.5" value={r1(d.x)} onchange={(e) => setNum("x", e.currentTarget.value)} /></label>
      <label>Y <input type="number" step="0.5" value={r1(d.y)} onchange={(e) => setNum("y", e.currentTarget.value)} /></label>
      <label>W <input type="number" step="0.5" min="0.5" value={r1(size.width)} onchange={(e) => setSize("width", e.currentTarget.value)} /></label>
      <label>H <input type="number" step="0.5" min="0.5" value={r1(size.height)} onchange={(e) => setSize("height", e.currentTarget.value)} /></label>
      <label>Scale %<input type="number" step="1" min="1" value={Math.round(d.scale * 1000) / 10} onchange={(e) => setScalePct(e.currentTarget.value)} title="Percent" /></label>
      <div class="ro">Rotation <span class="mono">{d.rotation}°</span></div>
    </div>
    <div class="row">
      <button onclick={() => rotateBy(-90)} title="Rotate 90° counter-clockwise">⟲ 90°</button>
      <button onclick={() => rotateBy(90)} title="Rotate 90° clockwise">⟳ 90°</button>
      <button class:on={d.mirror} onclick={() => app.updateDesign(d.id, { mirror: !d.mirror })} title="Mirror for heat-transfer vinyl">⇋ Mirror</button>
    </div>
    <div class="row">
      <button onclick={center}>Center on mat</button>
      <button class="danger" onclick={() => app.removeDesign(d.id)}>Remove</button>
    </div>
    {#if d.mirror}<p class="note">Mirrored: right for iron-on (HTV), wrong for regular adhesive vinyl.</p>{/if}
  {/if}
</section>

<style>
  .list { list-style: none; margin: 0 0 8px; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  .item { width: 100%; display: flex; justify-content: space-between; align-items: baseline; text-align: left; padding: 5px 8px; }
  .item.active { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, var(--panel-2)); }
  .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .props { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; }
  .props label { font-size: 12px; white-space: nowrap; }
  .props input { width: 70px; }
  .ro { display: flex; justify-content: space-between; align-items: center; margin: 6px 0; font-size: 12px; }
  .row { display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; }
  .row button { padding: 4px 9px; font-size: 12px; }
  button.on { border-color: var(--accent-2); color: var(--accent-2); }
  .note { font-size: 12px; color: var(--accent-2); margin: 8px 0 0; }
</style>
