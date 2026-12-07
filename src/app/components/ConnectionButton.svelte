<script lang="ts">
  import { app } from "../state.svelte";
  import { CutterSession } from "../../transport/session";
  import { SimulatorTransport } from "../../transport/simulator";
  import { ConnectError, type Transport } from "../../transport/types";
  import { WebUsbTransport, webUsbAvailable } from "../../transport/webusb";

  const supported = webUsbAvailable();

  async function attach(t: Transport) {
    t.onDisconnect = () => {
      app.note("Cutter disconnected", "err");
      app.session = null;
    };
    const s = new CutterSession(t);
    app.session = s;
    app.note(`Connected: ${s.machine?.name ?? t.productName}`, "ok");
    try {
      s.firmware = await s.firmwareVersion();
      if (s.machine) app.settings.areaWidthMm = s.machine.widthMm;
    } catch (e) {
      app.note(`Firmware query failed: ${e}`, "err");
    }
  }

  async function connect() {
    try {
      await attach(await WebUsbTransport.request());
    } catch (e) {
      if (e instanceof ConnectError && e.kind === "cancelled") return;
      app.note(`${e instanceof Error ? e.message : e}. Open the Hardware test page for step-by-step fixes.`, "err");
    }
  }

  async function disconnect() {
    await app.session?.close();
    app.session = null;
    app.note("Disconnected");
  }
</script>

{#if app.session}
  <div class="conn">
    <span class="dot"></span>
    <span class="name">{app.session.machine?.name ?? app.session.transport.productName}</span>
    {#if app.session.transport.kind === "simulator"}<span class="sim">sim</span>{/if}
    <button onclick={disconnect}>Disconnect</button>
  </div>
{:else}
  <div class="conn">
    <button onclick={() => attach(new SimulatorTransport())} title="Develop and preview without hardware">Simulator</button>
    <button class="primary" onclick={connect} disabled={!supported} title={supported ? "" : "WebUSB needs a Chromium browser"}>
      Connect cutter
    </button>
  </div>
{/if}

<style>
  .conn { display: flex; align-items: center; gap: 8px; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--ok); box-shadow: 0 0 8px var(--ok); }
  .name { font-size: 13px; }
  .sim { font-size: 11px; color: var(--warn); border: 1px solid var(--warn); border-radius: 999px; padding: 0 6px; }
</style>
