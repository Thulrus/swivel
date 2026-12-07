<script lang="ts">
  import { app } from "../state.svelte";
  import { createDesign } from "../../core/design";
  import { testPattern } from "../../core/testPattern";

  let fileInput: HTMLInputElement;

  function addTestPattern() {
    const paths = testPattern(25, 0, 0).map((pl, i) => ({ ...pl, id: `t${i}`, enabled: true, color: "#ff6b9a" }));
    app.addDesign(createDesign("Test pattern", paths, { x: 10, y: 10 }));
    app.note("Added test pattern");
  }

  async function onFiles(files: FileList | null) {
    for (const f of Array.from(files ?? [])) app.importSvgText(f.name, await f.text());
    fileInput.value = "";
  }

  function mirrorActive() {
    const d = app.activeDesign;
    if (!d) return app.note("Select a design first (click one of its paths)", "warn");
    app.updateDesign(d.id, { mirror: !d.mirror });
    app.note(`${d.name}: mirror ${d.mirror ? "off" : "on"}`);
  }

  // Planned tools. `ready: false` renders them disabled with a "coming soon" tooltip.
  const tools = [
    { icon: "⇪", label: "Import SVG", ready: true, run: () => fileInput.click() },
    { icon: "⬚", label: "Test pattern", ready: true, run: addTestPattern },
    { icon: "⇋", label: "Mirror selected design (HTV)", ready: true, run: mirrorActive },
    { icon: "T", label: "Text", ready: false, run: () => {} },
    { icon: "◯", label: "Shapes", ready: false, run: () => {} },
    { icon: "▦", label: "Weed border", ready: false, run: () => {} },
    { icon: "┅", label: "Tabs", ready: false, run: () => {} },
    { icon: "⧉", label: "Nest / fill", ready: false, run: () => {} },
  ];
</script>

<nav>
  {#each tools as t (t.label)}
    <button class="tool" disabled={!t.ready} title={t.ready ? t.label : `${t.label}: coming soon`} onclick={t.run}>
      <span>{t.icon}</span>
    </button>
  {/each}
  <input bind:this={fileInput} type="file" accept=".svg,image/svg+xml" multiple hidden onchange={(e) => onFiles(e.currentTarget.files)} />
</nav>

<style>
  nav {
    grid-area: tools;
    display: flex; flex-direction: column; gap: 6px; padding: 10px 8px;
    background: var(--panel); border-right: 1px solid var(--line);
  }
  .tool { width: 40px; height: 40px; padding: 0; font-size: 18px; display: grid; place-items: center; }
</style>
