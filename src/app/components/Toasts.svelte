<script lang="ts">
  import { app, type LogEntry } from "../state.svelte";

  // Show warnings, errors and successes as toasts for a few seconds.
  let visible = $state<LogEntry[]>([]);
  let seen = 0;
  $effect(() => {
    for (const entry of app.log) {
      if (entry.id <= seen) continue;
      seen = entry.id;
      if (entry.level === "info") continue;
      visible = [...visible, entry].slice(-4);
      const ms = entry.level === "ok" ? 3500 : 8000;
      setTimeout(() => (visible = visible.filter((v) => v.id !== entry.id)), ms);
    }
  });
</script>

<div class="toasts" aria-live="polite">
  {#each visible as t (t.id)}
    <div class="toast {t.level}">
      <span>{t.text}</span>
      <button aria-label="Dismiss" onclick={() => (visible = visible.filter((v) => v.id !== t.id))}>×</button>
    </div>
  {/each}
</div>

<style>
  .toasts { position: fixed; right: 336px; top: 64px; display: flex; flex-direction: column; gap: 8px; z-index: 10; max-width: 420px; }
  .toast {
    display: flex; gap: 10px; align-items: flex-start; background: var(--panel-2); border: 1px solid var(--line);
    border-left: 3px solid var(--accent); border-radius: 8px; padding: 8px 10px; font-size: 13px; box-shadow: 0 6px 20px #0006;
  }
  .toast.ok { border-left-color: var(--ok); }
  .toast.warn { border-left-color: var(--warn); }
  .toast.err { border-left-color: var(--err); }
  .toast span { flex: 1; }
  .toast button { padding: 0 6px; border: 0; background: transparent; color: var(--muted); font-size: 16px; line-height: 1; }
</style>
