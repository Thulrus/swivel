/**
 * Hardware test page. Plain TypeScript on top of the real core and transport
 * modules, so passing these tests means the app's foundation works.
 */

import "./spike.css";
import udevRule from "../../udev/70-swivel.rules?raw";
import { describeBytes, encode, type Command } from "../core/gpgl";
import { planJob, jobCommands, JobError, type CutSettings, type ToolMode } from "../core/job";
import { MACHINES, isFamilyImplemented, type MachineProfile } from "../core/machines";
import { testPattern } from "../core/testPattern";
import { parseStream, streamStats, SimulatorTransport } from "../transport/simulator";
import { CutterSession } from "../transport/session";
import { ConnectError, type Transport } from "../transport/types";
import { WebUsbTransport, webUsbAvailable } from "../transport/webusb";

// ---------- tiny DOM helpers ----------
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const btn = (id: string) => $<HTMLButtonElement>(id);
const form = $<HTMLFormElement>("job-form");
const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
const SVG_NS = "http://www.w3.org/2000/svg";

$("udev-rule").textContent = udevRule.trim();

// ---------- log ----------
const logEl = $("log");
const logLines: string[] = [];
const results: Record<string, string> = {};

function log(msg: string, cls = "") {
  const t = new Date().toISOString().slice(11, 23);
  const line = `${t}  ${msg}`;
  logLines.push(line);
  const div = document.createElement("div");
  div.textContent = line;
  if (cls) div.className = cls;
  logEl.appendChild(div);
  logEl.scrollTop = logEl.scrollHeight;
}

function traffic(dir: "tx" | "rx", bytes: Uint8Array) {
  const text = describeBytes(bytes);
  const shown = text.length > 160 ? `${text.slice(0, 160)}… (${bytes.length} bytes)` : text;
  log(`${dir === "tx" ? "→" : "←"} ${shown}`, dir);
}

// ---------- 1. environment ----------
function envCheck() {
  const ua = navigator.userAgent;
  const checks: [string, boolean, string][] = [
    ["Secure context (https or localhost)", window.isSecureContext, "Open this page over https:// or http://localhost."],
    ["WebUSB available", webUsbAvailable(), "Use Chrome, Edge, Brave or another Chromium browser."],
  ];
  const list = $("env-list");
  list.innerHTML = "";
  for (const [label, ok, fix] of checks) {
    const li = document.createElement("li");
    li.className = ok ? "ok" : "bad";
    li.innerHTML = `<span>${ok ? "✔" : "✘"}</span> ${label}${ok ? "" : ` <span class="muted">${fix}</span>`}`;
    list.appendChild(li);
  }
  const li = document.createElement("li");
  li.className = "muted";
  li.textContent = `Platform: ${platformName()} · ${ua.match(/(Chrome|Edg|Brave|OPR)\/[\d.]+/g)?.join(" ") ?? ua}`;
  list.appendChild(li);
  results.browser = `${platformName()} / ${ua.match(/(Chrome|Edg|OPR)\/[\d.]+/g)?.join(" ") ?? "unknown"}`;
  if (!checks.every(([, ok]) => ok)) btn("btn-connect").disabled = true;
}

function platformName() {
  const p = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform;
  if (/linux/i.test(p)) return "Linux";
  if (/win/i.test(p)) return "Windows";
  if (/mac/i.test(p)) return "macOS";
  if (/cros/i.test(p)) return "ChromeOS";
  return p || "unknown";
}

// ---------- 2. connection ----------
let session: CutterSession | null = null;

function setConnected(s: CutterSession | null) {
  session = s;
  const on = !!s;
  for (const id of ["btn-disconnect", "btn-status", "btn-fw", "btn-init", "btn-raw-send", "btn-raw-query"]) btn(id).disabled = !on;
  btn("btn-connect").disabled = on || !webUsbAvailable();
  btn("btn-sim").disabled = on;
  renderDeviceInfo();
  updateJob();
}

function renderDeviceInfo() {
  const dl = $("device-info");
  dl.innerHTML = "";
  if (!session) return;
  const t = session.transport;
  const m = session.machine;
  const rows: [string, string][] = [
    ["Device", t.productName],
    ["USB ID", `${hex(t.vendorId)}:${hex(t.productId)}`],
    ["Transport", t.kind === "webusb" ? "WebUSB" : "Simulator"],
    ["Model", m ? `${m.name} (${m.status})` : "Unknown Graphtec device: no profile yet"],
    ["Firmware", session.firmware ?? "not read yet"],
  ];
  if (m && !isFamilyImplemented(m)) rows.push(["⚠", `Job commands for the ${m.family} family aren't implemented yet. Status and firmware tests still work.`]);
  for (const [k, v] of rows) {
    const dt = document.createElement("dt");
    dt.textContent = k;
    const dd = document.createElement("dd");
    dd.textContent = v;
    dl.append(dt, dd);
  }
}

function attach(t: Transport) {
  t.onTraffic = traffic;
  t.onDisconnect = () => {
    log("Device disconnected.", "err");
    setConnected(null);
  };
  const s = new CutterSession(t);
  setConnected(s);
  log(`Connected: ${s.machine?.name ?? t.productName} (${hex(t.vendorId)}:${hex(t.productId)}) via ${t.kind}`, "ok");
  results.connect = "ok";
  results.device = `${hex(t.vendorId)}:${hex(t.productId)} ${s.machine?.name ?? "unknown model"}`;
  if (s.machine) {
    field("areaW").value = String(s.machine.widthMm);
    field("speed").max = String(s.machine.speedMax);
  }
}

btn("btn-connect").onclick = async () => {
  try {
    attach(await WebUsbTransport.request());
  } catch (e) {
    handleError(e, "connect");
  }
};

btn("btn-sim").onclick = () => attach(new SimulatorTransport());

btn("btn-disconnect").onclick = async () => {
  await session?.close();
  log("Disconnected.");
  setConnected(null);
};

// ---------- 3. diagnostics ----------
btn("btn-status").onclick = () =>
  guard("status", async (s) => {
    const st = await s.status();
    log(`Status: ${st}`, st === "unknown" ? "err" : "ok");
    results.status = st;
  });

btn("btn-fw").onclick = () =>
  guard("firmware", async (s) => {
    const fw = await s.firmwareVersion();
    s.firmware = fw;
    log(`Firmware: ${fw ?? "(no reply)"}`, fw ? "ok" : "err");
    results.firmware = fw ?? "no reply";
    renderDeviceInfo();
  });

btn("btn-init").onclick = () =>
  guard("init", async (s) => {
    const fw = await s.initialize();
    log(`Initialized. Firmware: ${fw ?? "(no reply)"}`, fw ? "ok" : "err");
    results.init = fw ? "ok" : "no reply";
    renderDeviceInfo();
  });

async function guard(name: string, fn: (s: CutterSession) => Promise<void>) {
  if (!session) return;
  try {
    await fn(session);
  } catch (e) {
    handleError(e, name);
  }
}

// ---------- 4. test job ----------
let currentCommands: Command[] = [];

function readSettings(): { settings: CutSettings; size: number; ox: number; oy: number } {
  const num = (n: string) => Number(field(n).value);
  const mode = (form.querySelector<HTMLInputElement>('input[name="mode"]:checked')?.value ?? "move-only") as ToolMode;
  return {
    size: num("size"),
    ox: num("ox"),
    oy: num("oy"),
    settings: {
      mode,
      speed: num("speed"),
      pressure: num("pressure"),
      bladeOffsetMm: num("offset"),
      autoBladeDepth: field("useDepth").checked ? num("depth") : null,
      passes: num("passes"),
      mediaCode: field("media").value === "" ? null : num("media"),
      trackEnhancing: false,
      endPosition: (form.elements.namedItem("end") as HTMLSelectElement).value as "home" | "below",
      areaWidthMm: num("areaW"),
      areaHeightMm: num("areaH"),
    },
  };
}

function machineForPlanning(): MachineProfile {
  // Without a connection, preview as a Portrait 2 (the maintainer's machine).
  return session?.machine ?? MACHINES.find((m) => m.id === "portrait2")!;
}

function updateJob() {
  const { settings, size, ox, oy } = readSettings();
  const warnEl = $("job-warnings");
  warnEl.innerHTML = "";
  let canRun = false;
  try {
    const job = planJob(testPattern(size, ox, oy), settings, machineForPlanning());
    currentCommands = jobCommands(job);
    for (const w of job.warnings) warnEl.insertAdjacentHTML("beforeend", `<div>⚠ ${escapeHtml(w)}</div>`);
    canRun = !!session && !session.isBusy;
  } catch (e) {
    currentCommands = [];
    warnEl.insertAdjacentHTML("beforeend", `<div class="err">✘ ${escapeHtml(e instanceof Error ? e.message : String(e))}</div>`);
  }
  const bytes = encode(currentCommands);
  const parsed = parseStream(bytes);
  // Rough time estimate: classic speed setting n ≈ n × 10 cm/s is optimistic, so use n × 5 cm/s.
  const stats = streamStats(parsed, Math.max(1, settings.speed) * 50);
  $("stats").textContent = currentCommands.length
    ? `tool down ${stats.cutMm.toFixed(0)} mm · travel ${stats.travelMm.toFixed(0)} mm · ${bytes.length} bytes`
    : "";
  $("commands").textContent = parsed.commands.join("\n");
  $("cmd-count").textContent = String(parsed.commands.length);
  drawPreview(settings, parsed.segments);

  const run = btn("btn-run");
  run.disabled = !canRun;
  run.textContent =
    settings.mode === "move-only" ? "Trace (tool up)" : settings.mode === "pen" ? "Draw with pen" : "Cut it";
  run.classList.toggle("danger", settings.mode === "cut");
}

function drawPreview(s: CutSettings, segments: ReturnType<typeof parseStream>["segments"]) {
  const svg = $("preview") as unknown as SVGSVGElement;
  const pad = 8;
  svg.setAttribute("viewBox", `${-pad} ${-pad} ${s.areaWidthMm + 2 * pad} ${s.areaHeightMm + 2 * pad}`);
  svg.innerHTML = "";
  const el = (tag: string, attrs: Record<string, string | number>, parent: Element = svg) => {
    const e = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    parent.appendChild(e);
    return e;
  };
  el("rect", { x: 0, y: 0, width: s.areaWidthMm, height: s.areaHeightMm, class: "mat" });
  const grid = el("g", { class: "grid" });
  for (let x = 10; x < s.areaWidthMm; x += 10) el("line", { x1: x, y1: 0, x2: x, y2: s.areaHeightMm, class: x % 50 ? "" : "major" }, grid);
  for (let y = 10; y < s.areaHeightMm; y += 10) el("line", { x1: 0, y1: y, x2: s.areaWidthMm, y2: y, class: y % 50 ? "" : "major" }, grid);
  el("circle", { cx: 0, cy: 0, r: 2.5, class: "origin" });
  const t = el("text", { x: 4, y: -2.5, class: "label" });
  t.textContent = "origin · x → across carriage · y ↓ feed";
  for (const seg of segments) {
    el("line", { x1: seg.x1, y1: seg.y1, x2: seg.x2, y2: seg.y2, class: seg.down ? "seg-cut" : "seg-travel" });
  }
}

form.addEventListener("input", updateJob);
form.addEventListener("change", updateJob);

btn("btn-run").onclick = () =>
  guard("job", async (s) => {
    const { settings } = readSettings();
    if (settings.mode === "cut" && !confirm("Cut for real with the blade? Make sure media is loaded and the blade depth suits it.")) return;
    btn("btn-run").disabled = true;
    btn("btn-stop").disabled = false;
    const progress = $<HTMLProgressElement>("progress");
    log(`Starting ${settings.mode} job: speed ${settings.speed}, force ${settings.pressure}…`);
    try {
      const result = await s.runJob(currentCommands, (p) => {
        progress.value = p.totalBytes ? p.sentBytes / p.totalBytes : 0;
        if (p.phase === "waiting") log("All commands sent; waiting for the cutter to finish (status polls not logged)…");
      });
      log(`Job ${result.phase} in ${(result.elapsedMs / 1000).toFixed(1)} s.`, result.phase === "done" ? "ok" : "err");
      results[`job:${settings.mode}`] = result.phase;
    } finally {
      btn("btn-stop").disabled = true;
      updateJob();
    }
  });

btn("btn-stop").onclick = () => {
  session?.cancel();
  log("Stop requested: no further commands will be sent.", "err");
};

// ---------- 5. raw console ----------
function parseRaw(): Command[] {
  return $<HTMLTextAreaElement>("raw")
    .value.split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = l.match(/^ESC\s+([0-9a-fA-F]{1,2})$/);
      return m ? Uint8Array.of(0x1b, parseInt(m[1]!, 16)) : l;
    });
}

btn("btn-raw-send").onclick = () => guard("raw", (s) => s.sendRaw(parseRaw()));
btn("btn-raw-query").onclick = () =>
  guard("raw", async (s) => {
    const reply = await s.transport.query(encode(parseRaw()), 5000);
    log(`Reply: ${reply ? describeBytes(reply) : "(none within 5 s)"}`, reply ? "ok" : "err");
  });

// ---------- errors & help ----------
function handleError(e: unknown, step: string) {
  if (e instanceof ConnectError) {
    results[step] = e.kind;
    if (e.kind === "cancelled") {
      log("No device selected. If your cutter wasn't in the list, check it's on, then see Troubleshooting.", "err");
      return;
    }
    log(`✘ ${e.message}`, "err");
    if (e.cause) log(`   cause: ${String(e.cause)}`, "err");
    openHelp();
    return;
  }
  if (e instanceof JobError) {
    log(`✘ ${e.message}`, "err");
    return;
  }
  results[step] = `error: ${e instanceof Error ? e.message : String(e)}`;
  log(`✘ ${step}: ${e instanceof Error ? e.message : String(e)}`, "err");
}

function openHelp() {
  const d = $<HTMLDetailsElement>("help-details");
  d.open = true;
  $("help").scrollIntoView({ behavior: "smooth" });
}

// ---------- log buttons ----------
btn("btn-copy-log").onclick = () => navigator.clipboard.writeText(logLines.join("\n"));
btn("btn-clear-log").onclick = () => {
  logLines.length = 0;
  logEl.innerHTML = "";
};
btn("btn-copy-report").onclick = () => {
  const lines = [
    "### Swivel hardware test report",
    "",
    ...Object.entries(results).map(([k, v]) => `- **${k}**: ${v}`),
    "",
    "<details><summary>Log</summary>",
    "",
    "```",
    ...logLines.slice(-200),
    "```",
    "</details>",
  ];
  void navigator.clipboard.writeText(lines.join("\n"));
  log("Test report copied to clipboard.", "ok");
};

// ---------- helpers ----------
function hex(n: number) {
  return n.toString(16).padStart(4, "0");
}
function escapeHtml(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

// ---------- boot ----------
envCheck();
setConnected(null);
log("Ready. Escape sequences show as ␛, command terminators as ␃.");

// Auto-reconnect to a previously granted cutter (no chooser needed).
if (webUsbAvailable() && window.isSecureContext) {
  WebUsbTransport.reconnect()
    .then((t) => t && attach(t))
    .catch((e) => handleError(e, "connect"));
}
