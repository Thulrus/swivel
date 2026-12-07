# Swivel

**Modern cutting software for Silhouette vinyl cutters. It runs in your browser, with nothing to install.**

Open the page in Chrome, plug in your cutter, drop in an SVG, and cut. Swivel talks to the machine
directly over WebUSB. It's named after the swivel blade that does the actual work.

> **Status: pre-alpha.** Cutting works end to end on a Portrait 2: import an SVG, choose paths, place it, cut.
> Includes cut ordering, overcut, tabs, weed border, material presets and test cuts.
> Not affiliated with Silhouette America or Graphtec.

## Try it

- **App:** https://thulrus.github.io/swivel/
- **Hardware test page:** https://thulrus.github.io/swivel/spike/

The test page connects to your cutter, reads its status and firmware, traces a test pattern with
the blade *up*, and then draws or cuts it. If something fails, it tells you how to fix it on your OS.

Requires Chrome, Edge, Brave or another Chromium browser (WebUSB). Linux and Windows need a one-time
setup step; see [docs/HARDWARE.md](docs/HARDWARE.md).

## Supported machines

| Model | Status |
|---|---|
| Silhouette Portrait 2 | ✅ verified (Linux, Chrome): trace + cut with AutoBlade, scale checked with calipers (25.0 mm) |
| Portrait, Cameo, Cameo 2 | should work (same command set), untested |
| Portrait 3/4, Cameo 3/4/5 | detected; job commands not implemented yet |

Have one of these? Please run the test page and
[file a test report](.github/ISSUE_TEMPLATE/machine-test-report.md).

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
