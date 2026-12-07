# Swivel

**Free, open-source cutting software for Silhouette vinyl cutters that runs in your browser.**

Plug your Silhouette Portrait or Cameo into your computer, open the web page in Chrome, drop in an
SVG and cut. There's nothing to install, no account, and no cloud: Swivel talks to the cutter
directly over USB from the browser (WebUSB). It works on Linux, Windows, macOS and ChromeOS.

### ▶ [Open Swivel](https://thulrus.github.io/swivel/)

![The Swivel editor: a heart and star design placed on the cutting mat, with the toolpath preview and cut settings](docs/images/screenshot.png)

> **Status: pre-alpha.** Cutting works end to end on a Portrait 2 (paper and adhesive vinyl verified).
> Other models need testers, see [Supported machines](#supported-machines).
> Swivel is an independent project, not affiliated with Silhouette America or Graphtec.

## Why

Silhouette Studio doesn't run on Linux, and on other systems it's a large install for what is often
"cut this SVG". Swivel is a small, focused alternative: it imports designs you made in Inkscape,
Illustrator, Affinity or anything else that saves SVG, and cuts them.

## Features

- **SVG import**: mm/in/px units (including Illustrator's 72 px/in), transforms, `<use>`, CSS classes, layers, curves and arcs
- **Place designs on the mat**: drag, nudge, set size or scale, rotate 90°, mirror (for heat-transfer vinyl), center
- **Choose what to cut**: click paths, box-select, or toggle by color or layer
- **Cut quality**: optimized order (inner shapes before outer, nearest-neighbour), overcut to close corners, tabs to keep parts attached
- **Weeding**: automatic weed border around the design
- **Material presets**: adhesive vinyl, HTV, sticker paper, cardstock, copy paper, plus your own; one-click test cut
- **What you see is what's cut**: the preview is drawn by decoding the exact command bytes sent to the machine
- **Simulator**: try everything without a cutter

## Quick start

1. **Use a Chromium browser**: Chrome, Edge, Brave or Opera. Firefox and Safari don't support WebUSB.
2. **One-time setup on Linux or Windows** so the browser can open the cutter
   (Linux: a udev rule; Windows: switch the driver to WinUSB with Zadig). macOS and ChromeOS usually
   need nothing. Step-by-step instructions: [docs/HARDWARE.md](docs/HARDWARE.md).
3. Open **[the app](https://thulrus.github.io/swivel/)**, turn the cutter on and click **Connect**.
4. Load the mat or media with the cutter's load button.
5. Drag an SVG onto the mat (or click *Load a sample design*), choose a material preset, and
   do a **Test** cut first.
6. Leave the mode on **Trace** to run the path with the blade up and check placement, then switch the
   mode to **Cut** and press the button again.

If connecting fails, the **[hardware test page](https://thulrus.github.io/swivel/spike/)** walks
through each step (browser check, connect, status, firmware, test pattern) and shows the fix for your OS.

## How it works

```
SVG file ──► parse to polylines ──► place on mat ──► pick paths ──► weed border, order, tabs, overcut
                                                                              │
cutter ◄── WebUSB (USB bulk transfer) ◄── GP-GL commands, blade offset ◄──────┘
```

Silhouette cutters speak **GP-GL**, a plotter command language from Graphtec. Swivel converts your
design into those commands in the browser and streams them to the cutter over the
[WebUSB API](https://developer.mozilla.org/docs/Web/API/WebUSB_API), the same way a desktop driver
would. Nothing is uploaded anywhere. Your settings are saved in the browser's local storage.
Protocol notes are in [docs/PROTOCOL.md](docs/PROTOCOL.md).

## Supported machines

| Model | Status |
|---|---|
| Silhouette Portrait 2 | ✅ verified (Linux, Chrome): paper and adhesive vinyl cut with AutoBlade, scale checked with calipers (25.0 mm) |
| Portrait, Cameo, Cameo 2 | should work (same command set), untested |
| Portrait 3/4, Cameo 3/4/5 | detected; job commands not implemented yet |

Have one of these? Please run the [hardware test page](https://thulrus.github.io/swivel/spike/) and
[file a test report](https://github.com/Thulrus/swivel/issues/new?template=machine-test-report.md).
It's the most useful contribution right now.

## Development

```sh
npm install
npm run dev        # http://localhost:5173 (app) and /spike/ (hardware test)
npm test           # unit tests (protocol, job planner, simulator)
npm run check      # type-check
npm run build      # static build → dist/
```

No cutter? Click **Simulator** in the app or on the test page. The simulator answers like a real
machine and previews exactly the bytes that would be sent.

Pushing to `main` deploys to GitHub Pages through [the workflow](.github/workflows/deploy.yml).
Enable it once under *Settings → Pages → Source: GitHub Actions*.

## How it's built

```
src/
  core/                 pure TypeScript, no DOM, fully unit-tested
    units.ts            mm ↔ machine units (20/mm)
    machines.ts         per-model profiles (USB IDs, sizes, limits, command family)
    gpgl.ts             GP-GL command builders, encoding, chunking, status decoding
    job.ts              polylines + settings → command stream (the single source of truth)
    testPattern.ts      calibration / orientation pattern
    pipeline.ts         enabled paths → weed border → order → tabs / overcut
    materials.ts        material presets
    design.ts           placed designs (position, scale, rotation, mirror)
    geometry/           SVG import, path data, ordering, tabs, overcut, weeding, transforms
  transport/
    webusb.ts           WebUSB transport (printer-class bulk endpoints, background reader)
    simulator.ts        fake cutter + GP-GL parser used for previews
    session.ts          handshake, status, job streaming, cancel
  app/                  Svelte 5 UI (editor shell)
  spike/                hardware test page (plain TS)
docs/
  PROPOSAL.md           original proposal & feasibility study
  HARDWARE.md           per-OS setup
  PROTOCOL.md           GP-GL notes: what we send and why
udev/70-swivel.rules    Linux permissions + usblp release
```

**Design rule:** the preview is rendered by parsing the *encoded command bytes* back into motion,
so what you see is exactly what gets cut.

## Roadmap

- [x] WebUSB transport, GP-GL encoder, job planner (classic family), simulator
- [x] Hardware test page
- [x] Verify on a Portrait 2: trace → cut (AutoBlade depth works; orientation matches preview)
- [x] SVG import (units incl. Illustrator's 72 px/in, transforms, `<use>`, CSS classes, layers, curves → polylines)
- [x] Place designs on the mat: drag, nudge, size, scale, rotate 90°, mirror, center
- [x] Select paths to cut (click, box, by color or layer)
- [x] Material presets (built-in starting points + your own, saved in the browser) and one-click test cuts
- [x] Path ordering (inside-first, nearest neighbour), overcut
- [x] Weed border, tabs/bridges
- [ ] Weed lines
- [ ] Text (opentype.js) and basic shapes
- [x] HTV mirror
- [ ] Nesting / fill the mat
- [ ] Undo/redo, saved projects (settings already persist), offline PWA
- [ ] Cameo 3/4/5 and Portrait 3/4 command families
- [ ] Web Bluetooth, print & cut (registration marks)

## Acknowledgements

The protocol is documented thanks to years of reverse-engineering work by the
[inkscape-silhouette](https://github.com/fablabnbg/inkscape-silhouette),
[py_silhouette](https://github.com/mossblaser/py_silhouette) and
[Robocut](https://github.com/Timmmm/robocut) projects. Swivel is an independent, MIT-licensed
implementation. Their docs were read, but none of their code was copied.

## License

[MIT](LICENSE)
