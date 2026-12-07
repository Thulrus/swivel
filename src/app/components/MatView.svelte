<script lang="ts">
  import { app } from "../state.svelte";
  import { placedSize } from "../../core/design";
  import { boundsOf, type Polyline } from "../../core/geometry/types";
  import { sourceId, WEED_BORDER_ID } from "../../core/pipeline";

  let svgEl: SVGSVGElement | undefined = $state();
  let showToolpath = $state(false);
  let spaceHeld = $state(false);

  async function loadSample() {
    const res = await fetch(new URL("samples/sample.svg", document.baseURI));
    if (res.ok) app.importSvgText("sample.svg", await res.text());
    else app.note("Couldn't load the sample", "err");
  }

  // ---------- view (zoom / pan) ----------
  const MARGIN = 12;
  let view = $state({ x: -MARGIN, y: -MARGIN, w: 230, h: 330 });
  let userZoomed = false;

  function fit() {
    userZoomed = false;
    view = { x: -MARGIN, y: -MARGIN, w: app.settings.areaWidthMm + 2 * MARGIN, h: app.settings.areaHeightMm + 2 * MARGIN };
  }
  $effect(() => {
    // Re-fit when the mat size changes, unless the user has zoomed.
    void app.settings.areaWidthMm;
    void app.settings.areaHeightMm;
    if (!userZoomed) fit();
  });
  const zoomPct = $derived(Math.round(((app.settings.areaWidthMm + 2 * MARGIN) / view.w) * 100));

  // ---------- preview (planned in app state from the processed paths) ----------
  const plan = $derived(app.plan);
  const weedBorder = $derived(app.processed.paths.find((p) => p.id === WEED_BORDER_ID));
  /** Start point of each source path, in cut order (tab pieces collapse into their path). */
  const starts = $derived.by(() => {
    const seen = new Set<string>();
    const out: { n: number; x: number; y: number }[] = [];
    for (const p of app.processed.paths) {
      const id = sourceId(p.id);
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ n: out.length + 1, ...p.points[0]! });
      if (out.length >= 300) break;
    }
    return out;
  });
  /** Marker size that stays readable at any zoom: ~1.4% of the visible width. */
  const markR = $derived(view.w * 0.007);

  // ---------- rendering helpers ----------
  const pointsAttr = (p: Polyline) => p.points.map((q) => `${q.x.toFixed(3)},${q.y.toFixed(3)}`).join(" ");

  /** Near-black strokes are invisible on the dark mat, so lighten them for display only. */
  function displayColor(c = "#000000") {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(c);
    if (!m) return c;
    const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h!, 16) / 255) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.3 ? "#e6e8ee" : c;
  }

  const active = $derived(app.activeDesign);
  const activeBox = $derived.by(() => {
    if (!active) return null;
    const s = placedSize(active);
    return { x: active.x, y: active.y, w: s.width, h: s.height };
  });

  const w = $derived(app.settings.areaWidthMm);
  const h = $derived(app.settings.areaHeightMm);
  const xs = $derived(Array.from({ length: Math.floor(w / 10) }, (_, i) => (i + 1) * 10));
  const ys = $derived(Array.from({ length: Math.floor(h / 10) }, (_, i) => (i + 1) * 10));

  // ---------- interaction ----------
  type Drag =
    | { kind: "pending"; pathId: string; designId: string; sx: number; sy: number; start: DOMPoint; inv: DOMMatrix; origin: { x: number; y: number } }
    | { kind: "move"; designId: string; start: DOMPoint; inv: DOMMatrix; origin: { x: number; y: number } }
    | { kind: "box"; start: DOMPoint; cur: DOMPoint; inv: DOMMatrix; mode: "only" | "add" | "remove"; sx: number; sy: number }
    | { kind: "pan"; start: DOMPoint; inv: DOMMatrix; origin: { x: number; y: number } };
  let drag = $state<Drag | null>(null);

  const toMm = (e: { clientX: number; clientY: number }, inv: DOMMatrix) => new DOMPoint(e.clientX, e.clientY).matrixTransform(inv);

  function onPointerDown(e: PointerEvent) {
    if (!svgEl) return;
    const inv = svgEl.getScreenCTM()!.inverse();
    const start = toMm(e, inv);
    svgEl.setPointerCapture(e.pointerId);
    if (e.button === 1 || (e.button === 0 && spaceHeld)) {
      drag = { kind: "pan", start, inv, origin: { x: view.x, y: view.y } };
      e.preventDefault();
      return;
    }
    if (e.button !== 0) return;
    const hit = (e.target as Element).closest<SVGElement>("[data-path]");
    if (hit) {
      const designId = hit.dataset.design!;
      const d = app.designs.find((x) => x.id === designId)!;
      drag = { kind: "pending", pathId: hit.dataset.path!, designId, sx: e.clientX, sy: e.clientY, start, inv, origin: { x: d.x, y: d.y } };
    } else {
      drag = { kind: "box", start, cur: start, inv, mode: e.shiftKey ? "add" : e.altKey ? "remove" : "only", sx: e.clientX, sy: e.clientY };
    }
  }

  function onPointerMove(e: PointerEvent) {
    if (!drag) return;
    const p = toMm(e, drag.inv);
    switch (drag.kind) {
      case "pending":
        if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 3) {
          app.activeDesignId = drag.designId;
          app.interacting = true;
          drag = { kind: "move", designId: drag.designId, start: drag.start, inv: drag.inv, origin: drag.origin };
        }
        break;
      case "move": {
        const snap = (v: number) => (e.altKey ? v : Math.round(v * 2) / 2); // 0.5 mm snap; Alt for free
        app.updateDesign(drag.designId, { x: snap(drag.origin.x + p.x - drag.start.x), y: snap(drag.origin.y + p.y - drag.start.y) });
        break;
      }
      case "box":
        drag = { ...drag, cur: p };
        break;
      case "pan":
        userZoomed = true;
        view = { ...view, x: drag.origin.x - (p.x - drag.start.x), y: drag.origin.y - (p.y - drag.start.y) };
        break;
    }
  }

  function onPointerUp(e: PointerEvent) {
    if (!drag) return;
    if (drag.kind === "pending") {
      app.togglePath(drag.pathId);
      app.activeDesignId = drag.designId;
    } else if (drag.kind === "box") {
      const moved = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 3;
      if (!moved) app.activeDesignId = null;
      else {
        const x0 = Math.min(drag.start.x, drag.cur.x);
        const x1 = Math.max(drag.start.x, drag.cur.x);
        const y0 = Math.min(drag.start.y, drag.cur.y);
        const y1 = Math.max(drag.start.y, drag.cur.y);
        const inside = app.world
          .filter((p) => {
            const b = boundsOf([p])!;
            return b.minX >= x0 && b.maxX <= x1 && b.minY >= y0 && b.maxY <= y1;
          })
          .map((p) => p.id);
        if (drag.mode === "only") app.cutOnly(inside);
        else app.setEnabled(inside, drag.mode === "add");
        if (inside.length) app.note(`${drag.mode === "remove" ? "Excluded" : "Selected"} ${inside.length} path${inside.length === 1 ? "" : "s"}`);
      }
    }
    drag = null;
    app.interacting = false;
  }

  function onWheel(e: WheelEvent) {
    if (!svgEl) return;
    e.preventDefault();
    userZoomed = true;
    const p = toMm(e, svgEl.getScreenCTM()!.inverse());
    const f = Math.exp(e.deltaY * 0.0015);
    const nw = Math.min(Math.max(view.w * f, 5), 3000);
    const k = nw / view.w;
    view = { x: p.x - (p.x - view.x) * k, y: p.y - (p.y - view.y) * k, w: nw, h: view.h * k };
  }

  function onKey(e: KeyboardEvent, down: boolean) {
    const t = e.target as HTMLElement;
    if (t.closest("input, textarea, select")) return;
    if (e.code === "Space") {
      spaceHeld = down;
      if (down) e.preventDefault();
      return;
    }
    if (!down) return;
    const d = app.activeDesign;
    if (!d) return;
    const step = e.shiftKey ? 10 : 1;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[e.key]) {
      e.preventDefault();
      app.updateDesign(d.id, { x: d.x + moves[e.key]![0], y: d.y + moves[e.key]![1] });
    } else if (e.key === "Delete" || e.key === "Backspace") {
      app.removeDesign(d.id);
      app.note(`Removed ${d.name}`);
    }
  }

  const box = $derived(
    drag?.kind === "box"
      ? { x: Math.min(drag.start.x, drag.cur.x), y: Math.min(drag.start.y, drag.cur.y), w: Math.abs(drag.cur.x - drag.start.x), h: Math.abs(drag.cur.y - drag.start.y), mode: drag.mode }
      : null,
  );
</script>

<svelte:window onkeydown={(e) => onKey(e, true)} onkeyup={(e) => onKey(e, false)} />

<div class="wrap" class:panning={spaceHeld || drag?.kind === "pan"}>
  <svg
    bind:this={svgEl}
    viewBox="{view.x} {view.y} {view.w} {view.h}"
    preserveAspectRatio="xMidYMid meet"
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    onpointercancel={() => {
      drag = null;
      app.interacting = false;
    }}
    onwheel={onWheel}
    role="application"
    aria-label="Cutting mat"
  >
    <rect class="mat" x="0" y="0" width={w} height={h} rx="1" />
    {#each xs as x (x)}<line class:major={x % 50 === 0} class="grid" x1={x} y1="0" x2={x} y2={h} />{/each}
    {#each ys as y (y)}<line class:major={y % 50 === 0} class="grid" x1="0" y1={y} x2={w} y2={y} />{/each}
    <circle class="origin" cx="0" cy="0" r="2" />

    {#if activeBox}
      <rect class="active-box" x={activeBox.x} y={activeBox.y} width={activeBox.w} height={activeBox.h} />
    {/if}

    {#each app.world as p (p.id)}
      {@const on = app.isEnabled(p.id)}
      {#if p.closed}
        <polygon class="path" class:off={!on} points={pointsAttr(p)} style:stroke={on ? displayColor(p.color) : null} />
        <polygon class="hit" data-path={p.id} data-design={p.designId} points={pointsAttr(p)} />
      {:else}
        <polyline class="path" class:off={!on} points={pointsAttr(p)} style:stroke={on ? displayColor(p.color) : null} />
        <polyline class="hit" data-path={p.id} data-design={p.designId} points={pointsAttr(p)} />
      {/if}
    {/each}

    {#if weedBorder}
      <polyline class="weed" points={pointsAttr(weedBorder)} />
    {/if}

    {#if showToolpath}
      <g class="toolpath">
        {#each plan.segments as s, i (i)}
          <line class={s.down ? "tp-cut" : "travel"} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} />
        {/each}
        {#each starts as st (st.n)}
          <circle class="start" cx={st.x} cy={st.y} r={markR} />
          <text class="order" x={st.x} y={st.y} font-size={markR * 1.25}>{st.n}</text>
        {/each}
      </g>
    {/if}

    {#if box}
      <rect class="box {box.mode}" x={box.x} y={box.y} width={box.w} height={box.h} />
    {/if}
  </svg>

  <div class="controls">
    <button onclick={fit} title="Fit the mat in view">Fit</button>
    <span class="zoom">{zoomPct}%</span>
    <label title="Show the processed cut (with tabs and overcut), travel moves and cut order"><input type="checkbox" bind:checked={showToolpath} /> Toolpath</label>
    {#if plan.cutMm}<span class="zoom">{(plan.cutMm / 1000).toFixed(2)} m cut · {(plan.travelMm / 1000).toFixed(2)} m travel</span>{/if}
  </div>

  {#if !app.designs.length}
    <div class="empty">
      <p><b>Drop an SVG here</b></p>
      <p>or use <i>Import SVG</i> in the toolbar. The test pattern is there too.</p>
      <button class="sample" onclick={loadSample}>Load a sample design</button>
    </div>
  {/if}

  {#if plan.error}<div class="error">{plan.error}</div>{/if}
  {#if app.processed.warnings.length}<div class="pwarn">{app.processed.warnings.join(" ")}</div>{/if}

  <div class="hint">
    Click a path to include/exclude it · Drag a design to move it (arrow keys nudge) · Drag on empty space to choose what to cut
    (<kbd>Shift</kbd> adds, <kbd>Alt</kbd> removes) · Scroll to zoom · Space+drag or middle-drag to pan
  </div>
</div>

<style>
  .wrap { position: absolute; inset: 0; }
  .wrap.panning svg { cursor: grab; }
  svg { width: 100%; height: 100%; display: block; touch-action: none; user-select: none; }
  .mat { fill: var(--mat); stroke: var(--line); stroke-width: 0.6; }
  .grid { stroke: #2a303c; stroke-width: 0.2; }
  .grid.major { stroke: #353c4a; stroke-width: 0.4; }
  .origin { fill: var(--accent); }

  .path { fill: none; stroke-width: 1.6; vector-effect: non-scaling-stroke; stroke-linejoin: round; pointer-events: none; }
  .path.off { stroke: var(--travel); stroke-dasharray: 3 3; opacity: 0.7; }
  .hit { fill: none; stroke: transparent; stroke-width: 10; vector-effect: non-scaling-stroke; pointer-events: stroke; cursor: pointer; }
  .hit:hover { stroke: color-mix(in srgb, var(--accent) 25%, transparent); }
  .weed { fill: none; stroke: var(--accent); stroke-width: 1.4; stroke-dasharray: 8 4; vector-effect: non-scaling-stroke; pointer-events: none; }
  .tp-cut { stroke: #fff; stroke-width: 0.8; vector-effect: non-scaling-stroke; opacity: 0.9; pointer-events: none; }
  .start { fill: var(--warn); pointer-events: none; }
  .order { fill: #111; font-family: var(--font); font-weight: 700; text-anchor: middle; dominant-baseline: central; pointer-events: none; }
  .travel { stroke: var(--warn); stroke-width: 1; stroke-dasharray: 2 3; vector-effect: non-scaling-stroke; opacity: 0.8; pointer-events: none; }
  .active-box { fill: none; stroke: var(--accent); stroke-width: 1; stroke-dasharray: 5 4; vector-effect: non-scaling-stroke; pointer-events: none; }
  .box { fill: color-mix(in srgb, var(--accent) 10%, transparent); stroke: var(--accent); stroke-width: 1; vector-effect: non-scaling-stroke; }
  .box.remove { fill: color-mix(in srgb, var(--err) 10%, transparent); stroke: var(--err); }

  .controls {
    position: absolute; top: 12px; left: 12px; display: flex; gap: 10px; align-items: center;
    background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 4px 10px 4px 4px; font-size: 12px;
  }
  .controls button { padding: 3px 10px; font-size: 12px; }
  .zoom { color: var(--muted); min-width: 3.5em; }
  .controls label { display: flex; gap: 4px; align-items: center; cursor: pointer; }

  .empty {
    position: absolute; left: 50%; top: 45%; transform: translate(-50%, -50%); pointer-events: none;
    text-align: center; color: var(--muted); background: color-mix(in srgb, var(--panel) 85%, transparent);
    border: 2px dashed var(--line); border-radius: var(--radius); padding: 18px 28px; max-width: 360px;
  }
  .empty p { margin: 4px 0; }
  .empty .sample { pointer-events: auto; margin-top: 10px; }
  .error {
    position: absolute; left: 12px; right: 12px; bottom: 44px; color: var(--err); max-height: 30%; overflow: auto;
    background: var(--panel); border: 1px solid var(--err); border-radius: 8px; padding: 8px 12px; white-space: pre-wrap; font-size: 12px;
  }
  .pwarn { position: absolute; left: 12px; top: 52px; font-size: 12px; color: var(--warn); background: var(--panel); border: 1px solid var(--warn); border-radius: 8px; padding: 4px 10px; }
  .hint { position: absolute; left: 12px; right: 12px; bottom: 10px; font-size: 11px; color: var(--muted); text-align: center; pointer-events: none; }
  kbd { font-family: var(--mono); font-size: 10px; border: 1px solid var(--line); border-radius: 3px; padding: 0 3px; }
</style>
