<script lang="ts">
  import ConnectionButton from "./components/ConnectionButton.svelte";
  import Toolbar from "./components/Toolbar.svelte";
  import MatView from "./components/MatView.svelte";
  import SettingsPanel from "./components/SettingsPanel.svelte";
  import StatusBar from "./components/StatusBar.svelte";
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
  <main>
    <MatView />
  </main>
  <aside>
    <SettingsPanel />
  </aside>
  <StatusBar />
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
  aside { grid-area: aside; background: var(--panel); border-left: 1px solid var(--line); overflow: auto; }
  :global(#app) { height: 100vh; }
</style>
