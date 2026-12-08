<script lang="ts">
  import { app } from "../state.svelte";

  const o = app.process;
</script>

<section>
  <h3>Cut options</h3>
  <label title="Optimized cuts shapes inside other shapes first (so pieces don't shift) and keeps travel short">
    Order
    <select bind:value={o.order}>
      <option value="optimized">Optimized</option>
      <option value="document">File order</option>
    </select>
  </label>
  <label title="Cut a little past the start of closed shapes so the seam fully closes. 0 = off">
    Overcut (mm) <input type="number" min="0" max="5" step="0.1" bind:value={o.overcutMm} />
  </label>

  <label class="check"><input type="checkbox" bind:checked={o.weedBorder.enabled} /> Weed border</label>
  {#if o.weedBorder.enabled || (o.weedLines.enabled && o.weedLines.target === "background")}
    <label class="sub">Margin (mm) <input type="number" min="0" max="50" step="0.5" bind:value={o.weedBorder.marginMm} /></label>
  {/if}

  <label class="check" title="Extra straight cuts so big areas peel away in smaller, easier pieces. They stop at the edges of your design and never cut into it">
    <input type="checkbox" bind:checked={o.weedLines.enabled} /> Split weeding into pieces
  </label>
  {#if o.weedLines.enabled}
    <label class="sub">Piece size
      <select bind:value={o.weedLines.size}>
        <option value="small">Small (~25 mm)</option>
        <option value="medium">Medium (~50 mm)</option>
        <option value="large">Large (~100 mm)</option>
      </select>
    </label>
    <label class="sub" title="Background: the waste around and inside your design. Design: the shapes themselves, for when those are what you peel away (stencils)">Split
      <select bind:value={o.weedLines.target}>
        <option value="background">Background</option>
        <option value="design">Design shapes</option>
      </select>
    </label>
    {#if o.weedLines.target === "background" && !o.weedBorder.enabled}
      <p class="sub note">Also cuts the weed border, so the background pieces have an outer edge.</p>
    {/if}
  {/if}

  <label class="check"><input type="checkbox" bind:checked={o.tabs.enabled} /> Tabs (keep parts attached)</label>
  {#if o.tabs.enabled}
    <label class="sub">Tab width (mm) <input type="number" min="0.2" max="10" step="0.1" bind:value={o.tabs.widthMm} /></label>
    <label class="sub">Spacing (mm) <input type="number" min="5" max="500" step="5" bind:value={o.tabs.spacingMm} /></label>
    <label class="sub">On
      <select bind:value={o.tabs.scope}>
        <option value="outer">Outer shapes</option>
        <option value="all">All closed shapes</option>
      </select>
    </label>
  {/if}
</section>

<style>
  .check { justify-content: flex-start !important; cursor: pointer; }
  .sub { padding-left: 22px; font-size: 13px; }
  select { width: 140px !important; }
  .note { margin: 0; color: var(--muted, #9aa3b2); font-size: 12px; }
</style>
