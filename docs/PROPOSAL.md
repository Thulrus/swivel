# Browser-Based Vinyl Cutter Software: Proposal & Feasibility

*Project name: **Swivel** (after the swivel blade). Drafted 2026-12-06.*

> **Decisions made (2026-12-06):** MIT license (clean-room implementation, no copied GPL/AGPL code),
> Svelte 5 + Vite + TypeScript, print-and-cut out of v1. See §11.

## 1. The idea in one paragraph

A static web app, hosted free on GitHub Pages, that drives a Silhouette (and eventually other Graphtec-protocol) cutter **directly from Chrome**: no installs, no drivers (mostly), no Silhouette Studio, no Inkscape plugin. You drop in an SVG, arrange it on a virtual mat, pick which paths to cut, tweak blade/pressure/speed, preview the exact toolpath, and hit Cut. It should feel like a modern design tool, not a print dialog from 2009.

## 2. Verdict: feasible, with one correction

**Yes, this is very doable**, and the hard part (talking to the hardware) has already been proven by other projects. One correction to the original assumption:

> **It's WebUSB, not Web Serial.** The cutter is not a serial device. It's a **USB printer-class device** with two bulk endpoints. Chrome's **WebUSB** API can talk to it directly. The browser restriction is the same either way: Chromium browsers only (Chrome, Edge, Brave, Opera, plus Chrome on Android). Firefox and Safari don't ship WebUSB.

### What I found on this machine

| Item | Value |
|---|---|
| USB ID | `0b4d:1132` (Graphtec America), the **Silhouette Portrait 2** (AutoBlade) |
| Interface | Class 7 (Printer), subclass 1, protocol 2 (bidirectional) |
| Endpoints | `EP 1 OUT` bulk, 64 B and `EP 2 IN` bulk, 64 B |
| Kernel driver | `usblp` has claimed it (shows up as `/dev/usb/lp4`) |
| Device node | `/dev/bus/usb/001/010` is `root:lp 0664`; **your user can't write to it** (not in `lp`) |
| Browser | Google Chrome 158 installed ✔ |

*(An earlier draft called this the original Portrait. Both reference drivers map `0x1132` to the Portrait 2.)*

Printer class is **not** on Chrome's WebUSB blocklist of protected interface classes (HID, mass storage, audio, video, smart card and similar), so Chrome is allowed to claim it. On Linux, two small things stand in the way, and both are one-time fixes:

1. **Permissions:** a udev rule granting the logged-in user access (`TAG+="uaccess"` for vendor `0b4d`).
2. **The `usblp` driver** holds the interface. We either unbind it with a udev rule or blacklist it for this device. The first spike must check whether Chrome can claim the interface while `usblp` is bound. If it can't, the app's setup page ships the rule.

The app can detect each of these failures and show the exact fix for the user's OS.

## 3. Platform reality check

| Platform | Expected status | Notes |
|---|---|---|
| **Linux** | ✅ Works after a one-time udev rule | We can ship the rule and a copy-paste command. |
| **macOS** | ✅ Likely works out of the box | Other WebUSB cutter projects report it working. To verify. |
| **Windows** | ⚠️ Works after a driver swap | Windows binds `usbprint.sys`, and WebUSB can't use that. The user must install **WinUSB via Zadig** once. Downside: Silhouette Studio may stop seeing the cutter until it's reverted. This is the biggest UX wart and needs a clear guide. |
| **ChromeOS** | ✅ Probably | Good story for schools and makerspaces. |
| **Android (Chrome)** | 🤔 Possible with USB-OTG | A fun bonus, not a goal. |
| **Bluetooth (Portrait 3/4, Cameo 4/5)** | 🤔 Later, via Web Bluetooth | Other projects have shown this. Not relevant to the Portrait 2. |

## 4. How it talks to the cutter

Silhouette machines speak a dialect of **Graphtec GP-GL**: plain ASCII commands terminated by `0x03` (ETX), sent over the bulk OUT endpoint. Status comes back on the IN endpoint (for example, `ESC 0x05` returns ready, busy, or "no media loaded"). A cut job is roughly:

```
init / reset  →  set media, speed, force, blade offset  →  move & draw commands  →  home
```

Units are fractions of a mm (Silhouette uses 20 units/mm), so the app's job is to turn SVG geometry into a well-ordered list of polylines in those units. The protocol is **thoroughly documented by existing open-source drivers** (see §8), so there's very little reverse-engineering left to do. We'd write our own clean implementation from those docs.

Firmware details differ slightly between models (Portrait 1/2/3/4, Cameo 1–5, Curio), mostly in init sequences, maximum force, mat sizes and tool options. That calls for a **per-model profile table** in the code.

## 5. Architecture

Everything runs client-side. There is no server, so GitHub Pages is a perfect fit.

```
┌─────────────────────────────────────────────────────────────┐
│ UI (canvas editor, panels, mat view, cut preview)           │
├─────────────────────────────────────────────────────────────┤
│ Document model: shapes, layers, per-path cut settings       │
├─────────────────────────────────────────────────────────────┤
│ Geometry pipeline                                           │
│   SVG import → flatten transforms → curves→polylines        │
│   → boolean ops / offset (weed borders, kerf) → tabs        │
│   → path ordering & direction → overcut → clip to mat       │
├─────────────────────────────────────────────────────────────┤
│ Job planner: polylines + settings → GP-GL command stream    │
├──────────────────────┬──────────────────────────────────────┤
│ Transport: WebUSB    │ Transport: Simulator (no hardware)   │
│ (later: Web BT)      │ animates the exact command stream    │
└──────────────────────┴──────────────────────────────────────┘
```

**Key design rule:** the preview is rendered **from the same GP-GL command stream** that gets sent to the machine. What you see is literally what cuts. This also makes the whole thing testable without a cutter, which matters a lot for contributors who don't own one.

### Suggested stack

- **TypeScript + Vite**, deployed to Pages by a GitHub Action.
- **UI:** Svelte or React (either is fine; Svelte keeps the bundle small).
- **Canvas:** **Paper.js** is a strong fit. It gives SVG import, path booleans, offsetting helpers, hit-testing and selection out of the box. Konva or a custom canvas are alternatives.
- **Clipper2 (WASM/JS)** for robust polygon offsetting and booleans (weeding borders, kerf compensation).
- **opentype.js** for text → paths with any uploaded TTF/OTF or Google Font.
- **IndexedDB** for saved projects, machine profiles and material presets. Works offline as a **PWA**.

## 6. Features

### MVP (the "I'd use this instead of the Inkscape plugin" bar)
- Connect/disconnect, machine status (ready / no mat / busy), a guided first-connection page with OS-specific fixes.
- Import SVG (correct units/DPI, transforms, groups, `<use>`, basic shapes → paths).
- Virtual mat (Portrait 8"×12", plus roll / no-mat mode) with move/scale/rotate.
- **Select which paths to cut**: click, box-select, or select by stroke color/layer.
- Cut settings: force, speed, AutoBlade depth (Portrait 2+), or a manual-blade reminder for the original Portrait, passes, blade offset.
- **Material presets** (vinyl, HTV, cardstock, sticker paper…) that users can edit and share.
- **Toolpath preview + simulator** with travel moves, order and direction.
- Test cut (small square-in-triangle) at the current settings.
- Cancel/pause.

### v1 (where it gets genuinely better than existing tools)
- **Weeding helpers:** auto weed border (offset box around the design), weed lines between separated elements.
- **Tabs/bridges**, so small pieces don't fall out or so you can make "perforated" cuts.
- **Overcut** to close corners cleanly, plus a lead-in/lead-out option.
- **Smart path ordering:** inner contours before outer (so pieces don't shift), nearest-neighbor travel optimization.
- **Mirror** for HTV (iron-on), with a big warning toggle so nobody forgets it.
- **Nesting / auto-layout** to fit many copies with minimal waste, and "fill the mat" with N copies.
- Text tool with real fonts, plus simple shapes (rect, rounded rect, circle, star, polygon).
- Multi-color jobs: split by color into separate cut sessions with alignment marks.
- Undo/redo, save/load project files, offline PWA.

### Later / stretch
- **Print & Cut** with registration marks (the optical sensor). This is the hard one and very model-specific.
- Pen/sketch tool support, scoring/perforation tools.
- Image → vector tracing (potrace in WASM).
- Web Bluetooth for newer machines.
- Other GP-GL-family cutters (Graphtec CE, Craft ROBO) and maybe HPGL cutters.
- Import of `.studio3` files (other projects have shown this is possible).

## 7. Risks and hard parts

| Risk | Severity | Mitigation |
|---|---|---|
| **Windows driver swap (Zadig)** | High (UX) | Excellent step-by-step guide. Detect the failure and link to it. Can't be avoided, because it's an OS-level limitation. |
| **Model coverage:** we only own a Portrait 2 | Medium | Per-model profile table, simulator-first testing, ask the community for test reports ("works on my Cameo 4" issue template). Mark untested models clearly. |
| **Hardware safety:** a bad command can drive the blade hard into the mat, or a job can run off the media | Medium | Clamp force/speed to per-model limits, bounds-check every coordinate against the mat, always run a dry-run validation first, keep an obvious Stop button. |
| **SVG edge cases** (units, nested transforms, clip paths, strokes that should be outlines) | Medium | Lean on Paper.js import, plus a "convert stroke to outline" tool. Build a test corpus of nasty SVGs. |
| **Blade offset / drag-knife compensation** | Low–Medium | Silhouette firmware applies blade offset itself (`FC` command). Verify, and add software compensation only if needed. |
| **Linux `usblp` conflict** | Low | Ship a udev rule. Verify in the first spike. |
| **Browser lock-in** (Chromium only) | Low | Accept it and say so up front. The simulator/editor still works in any browser. Only the Cut button needs Chromium. |

## 8. Prior art (and why build another one?)

There's more here than expected, and some of it is recent:

- [**inkscape-silhouette**](https://github.com/fablabnbg/inkscape-silhouette): the Inkscape plugin you've used. It's the de facto protocol reference, and GPL-licensed.
- [**py_silhouette / Plottie**](https://github.com/mossblaser/py_silhouette) ([writeup](http://jhnet.co.uk/projects/plotter)): a Portrait-focused Python driver with **excellent protocol documentation** in `device.py`.
- [**vishnubob/silhouette**](https://github.com/vishnubob/silhouette): an older MIT Python library.
- [**capaulson/plotter**](https://github.com/capaulson/plotter): a cross-platform open Portrait driver.
- [**BladePilot**](https://github.com/TechnikWeber/BladePilot): a desktop app (Rust/Tauri, MIT), Linux-first. Tested on Portrait 4.
- [**ben-hawks/sticker-studio**](https://github.com/ben-hawks/sticker-studio): a print-and-cut **web app using WebUSB/Web Bluetooth**, sticker-focused.
- [**marcrleonard/StickerBed**](https://github.com/marcrleonard/StickerBed): sticker layout plus cutting, Mac app or Chrome/WebUSB, AGPL.
- [**jabarron/CameoCut5**](https://github.com/jabarron/CameoCut5): browser-only, Cameo 5 only.
- [**cuthulhu**](https://github.com/vcolombo/cuthulhu): cross-platform desktop cutting software (Silhouette, GCC, HPGL). GPLv3, early WIP.
- [**Silhoof-Studio**](https://github.com/ErinSteph/Silhoof-Studio): desktop suite for Graphtec, Silhouette and Brother. Has presets, overcut and HTV mirroring.
- [**Robocut**](https://github.com/Timmmm/robocut): the long-standing Qt desktop app.
- [CuriousTimo/Maker-Connect #234](https://github.com/CuriousTimo/Maker-Connect/issues/234): a discussion comparing several of these.

**The takeaway:** WebUSB-to-Silhouette is proven, so the technical risk is low. The existing browser tools are **sticker / print-and-cut focused or single-model**. Nobody yet has a polished, general-purpose, **vinyl-first** tool (weeding borders, tabs, path selection, ordering, nesting, presets, HTV mirroring) that runs from a URL. That's the gap. Before building, it's worth an hour trying sticker-studio and StickerBed on your Portrait to see what they do well and badly.

**Licensing note:** if we want a permissive license (MIT), we must **not copy code** from the GPL/AGPL projects. Reading their docs to understand the protocol is fine. If GPL-3.0 is acceptable, we're free to port from inkscape-silhouette directly. That's a decision for you (see §11).

## 9. Legal / naming

- Interoperability via a reverse-engineered protocol is common and broadly fine. Plenty of open-source drivers have existed for over a decade.
- **Don't use "Silhouette", "Cameo", "Portrait" or "Cricut" in the project name or logo.** Use them only descriptively ("works with Silhouette Portrait and Cameo cutters"), with a "not affiliated with" disclaimer.
- Don't bundle or redistribute Silhouette's firmware, fonts or design-store assets.

## 10. Plan

**Phase 0: Hardware spike (one evening).** ✅ Built: `spike/index.html`. Connect → status → firmware → trace a test pattern with the tool *up* → pen → cut. It settles every remaining unknown on Linux (udev, `usblp`, init sequence for the Portrait 2).

**Phase 1: Core engine (no UI polish).** SVG → polylines → GP-GL, the simulator transport, a per-model profile table, and unit tests against golden command streams.

**Phase 2: MVP app.** Mat editor, path selection, settings and presets, preview, cut. Deploy to Pages and dogfood on real vinyl.

**Phase 3: v1 features.** Weeding, tabs, ordering, nesting, text, HTV mirror, PWA/offline.

**Phase 4: Community.** Public repo, contributor guide, a "machine test report" issue template, and a call for Cameo/Portrait 2-4 owners to verify.

## 11. Decisions (resolved 2026-12-06)

1. **License:** MIT. A clean-room implementation; protocol knowledge comes from the docs, no code is copied.
2. **Name:** Swivel. ("KissCut" was considered, but [au12/kisscut](https://github.com/au12/kisscut) already exists in this space.)
3. **UI framework:** Svelte 5.
4. **Scope of v1:** vinyl-first; print-and-cut later.
5. Still worth doing: try sticker-studio and StickerBed to borrow good UX ideas.
