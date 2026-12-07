<script lang="ts">
  import { app } from "../state.svelte";
  import { testPattern } from "../../core/testPattern";

  function addTestPattern() {
    const polylines = testPattern(25, 10, 10);
    app.paths = polylines.map((pl, i) => ({ ...pl, id: `test-${i}`, enabled: true, color: "#ff6b9a" }));
    app.note("Added test pattern");
  }

  // Planned tools. `ready: false` renders them disabled with a "coming soon" tooltip.
  const tools = [
    { icon: "⬚", label: "Test pattern", ready: true, run: addTestPattern },
    { icon: "⇪", label: "Import SVG", ready: false, run: () => {} },
    { icon: "T", label: "Text", ready: false, run: () => {} },
    { icon: "◯", label: "Shapes", ready: false, run: () => {} },
    { icon: "▦", label: "Weed border", ready: false, run: () => {} },
    { icon: "┅", label: "Tabs", ready: false, run: () => {} },
    { icon: "⇋", label: "Mirror (HTV)", ready: false, run: () => {} },
    { icon: "⧉", label: "Nest / fill", ready: false, run: () => {} },
  ];
</script>

<nav>
  {#each tools as t (t.label)}
    <button class="tool" disabled={!t.ready} title={t.ready ? t.label : `${t.label}: coming soon`} onclick={t.run}>
      <span>{t.icon}</span>
    </button>
  {/each}
</nav>

<style>
  nav {
    grid-area: tools;
    display: flex; flex-direction: column; gap: 6px; padding: 10px 8px;
    background: var(--panel); border-right: 1px solid var(--line);
  }
  .tool { width: 40px; height: 40px; padding: 0; font-size: 18px; display: grid; place-items: center; }
</style>
