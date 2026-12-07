<script lang="ts">
  import { app } from "../state.svelte";
  const last = $derived(app.log.at(-1));
</script>

<footer>
  <span class="machine">{app.machine.name} · {app.machine.widthMm} mm wide · {app.machine.status}</span>
  {#if last}<span class="msg {last.level}">{last.text}</span>{/if}
</footer>

<style>
  footer {
    grid-area: status; display: flex; gap: 16px; align-items: center; padding: 0 14px;
    font-size: 12px; color: var(--muted); background: var(--panel); border-top: 1px solid var(--line);
    white-space: nowrap; overflow: hidden;
  }
  .msg { overflow: hidden; text-overflow: ellipsis; }
  .msg.ok { color: var(--ok); }
  .msg.err { color: var(--err); }
</style>
