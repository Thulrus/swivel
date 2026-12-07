<script lang="ts">
  import { app } from "../state.svelte";

  interface Group {
    key: string;
    label: string;
    ids: string[];
    on: number;
  }

  function groupBy(by: (p: (typeof app.world)[number]) => string | undefined): Group[] {
    const m = new Map<string, string[]>();
    for (const p of app.world) {
      const k = by(p);
      if (k === undefined) continue;
      m.set(k, [...(m.get(k) ?? []), p.id]);
    }
    return [...m].map(([key, ids]) => ({ key, label: key, ids, on: ids.filter((id) => app.isEnabled(id)).length }));
  }

  const colors = $derived(groupBy((p) => p.color));
  const layers = $derived(groupBy((p) => p.layer));
  const total = $derived(app.world.length);
  const enabled = $derived(app.cutPaths.length);

  function setGroup(g: Group, on: boolean) {
    app.setEnabled(g.ids, on);
  }
  function invert() {
    for (const p of app.world) app.togglePath(p.id);
  }
</script>

<section>
  <h3>Cut paths <span class="count">{enabled} of {total}</span></h3>
  {#if total}
    <div class="row">
      <button onclick={() => app.setEnabled(app.world.map((p) => p.id), true)}>All</button>
      <button onclick={() => app.setEnabled(app.world.map((p) => p.id), false)}>None</button>
      <button onclick={invert}>Invert</button>
    </div>

    {#if colors.length > 1}
      <h4>By color</h4>
      {#each colors as g (g.key)}
        <label class="group">
          <input type="checkbox" checked={g.on === g.ids.length} indeterminate={g.on > 0 && g.on < g.ids.length} onchange={(e) => setGroup(g, e.currentTarget.checked)} />
          <span class="swatch" style:background={g.key}></span>
          <span class="mono small">{g.label}</span>
          <span class="muted small right">{g.on}/{g.ids.length}</span>
        </label>
      {/each}
    {/if}

    {#if layers.length > 1}
      <h4>By layer</h4>
      {#each layers as g (g.key)}
        <label class="group">
          <input type="checkbox" checked={g.on === g.ids.length} indeterminate={g.on > 0 && g.on < g.ids.length} onchange={(e) => setGroup(g, e.currentTarget.checked)} />
          <span class="small">{g.label}</span>
          <span class="muted small right">{g.on}/{g.ids.length}</span>
        </label>
      {/each}
    {/if}
  {:else}
    <p class="muted">Paths appear here after you import a design.</p>
  {/if}
</section>

<style>
  .count { float: right; text-transform: none; letter-spacing: 0; color: var(--text); font-weight: 600; }
  h4 { font-size: 11px; color: var(--muted); font-weight: 600; margin: 10px 0 4px; }
  .row { display: flex; gap: 6px; }
  .row button { padding: 4px 10px; font-size: 12px; }
  .group { display: flex; align-items: center; gap: 8px; margin: 3px 0; cursor: pointer; }
  .swatch { width: 14px; height: 14px; border-radius: 3px; border: 1px solid var(--line); flex: none; }
  .right { margin-left: auto; }
</style>
