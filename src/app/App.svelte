<script lang="ts">
  import ConnectionButton from "./components/ConnectionButton.svelte";
  import Toolbar from "./components/Toolbar.svelte";
  import MatView from "./components/MatView.svelte";
  import SettingsPanel from "./components/SettingsPanel.svelte";
  import StatusBar from "./components/StatusBar.svelte";
  import DesignsPanel from "./components/DesignsPanel.svelte";
  import PathsPanel from "./components/PathsPanel.svelte";
  import CutOptionsPanel from "./components/CutOptionsPanel.svelte";
  import Toasts from "./components/Toasts.svelte";
  import { app } from "./state.svelte";

  let dragOver = $state(false);

  async function onDrop(e: DragEvent) {
    e.preventDefault();
    dragOver = false;
    const files = Array.from(e.dataTransfer?.files ?? []).filter((f) => /\.svg$/i.test(f.name) || f.type === "image/svg+xml");
    if (!files.length) return app.note("Only SVG files can be imported", "warn");
    for (const f of files) app.importSvgText(f.name, await f.text());
  }
</script>

<div class="shell">
  <header>
    <div class="brand"><img class="logo" src="./favicon.svg" alt="" /> Swivel <span class="tag">pre-alpha</span></div>
    <div class="right">
      <a href="./spike/" class="link">Hardware test</a>
      <ConnectionButton />
    </div>
  </header>
  <Toolbar />
  <main
    class:drag-over={dragOver}
    ondragover={(e) => {
      e.preventDefault();
      dragOver = true;
    }}
    ondragleave={() => (dragOver = false)}
    ondrop={onDrop}
  >
    <MatView />
  </main>
  <aside class="side">
    <DesignsPanel />
    <PathsPanel />
    <CutOptionsPanel />
    <SettingsPanel />
  </aside>
  <StatusBar />
  <Toasts />
</div>

<style>
  .shell {
    display: grid;
    grid-template-columns: 56px 1fr 320px;
    grid-template-rows: 52px 1fr 28px;
    grid-template-areas:
      "header header header"
      "tools  main   aside"
      "status status status";
    height: 100vh;
  }
  header {
    grid-area: header;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 16px;
    background: var(--panel);
    border-bottom: 1px solid var(--line);
  }
  .brand { font-weight: 700; font-size: 17px; }
  .logo { width: 20px; height: 20px; vertical-align: -4px; margin-right: 4px; }
  .tag {
    font-size: 11px; font-weight: 600; color: var(--accent-2);
    border: 1px solid var(--accent-2); border-radius: 999px; padding: 1px 7px; margin-left: 6px;
  }
  .right { display: flex; gap: 14px; align-items: center; }
  .link { font-size: 13px; }
  main { grid-area: main; overflow: hidden; position: relative; }
  main.drag-over { outline: 2px dashed var(--accent); outline-offset: -8px; }
  aside { grid-area: aside; background: var(--panel); border-left: 1px solid var(--line); overflow-y: auto; overflow-x: hidden; }
  :global(#app) { height: 100vh; }
</style>
