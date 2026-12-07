# GP-GL protocol notes

What Swivel sends, and why. These notes come from reading the public documentation and
source of [inkscape-silhouette](https://github.com/fablabnbg/inkscape-silhouette) (GPL) and
[py_silhouette](https://github.com/mossblaser/py_silhouette), and from testing on hardware.
**No code was copied.** Swivel is an independent MIT-licensed implementation.

## Framing

- Text commands are ASCII, terminated by **ETX `0x03`**.
- Escape sequences are **ESC `0x1b`** + one byte, with no terminator.
- Responses are ASCII, ETX-terminated, sometimes space-padded (`"    0␃"`).
- Writes are chunked at ≤1024 bytes, split only after an ETX. USB bulk flow control throttles the host.

## Units and axes

- 20 units per mm (`SU`).
- Coordinates are sent **y,x**: y is the feed direction (media moving towards you), x runs across the carriage.
- Origin is the home position (top-left when facing the machine).

## Queries

| Bytes | Meaning | Reply |
|---|---|---|
| `ESC 0x05` | status | `0` ready · `1` moving · `2` no media · `3` paused |
| `ESC 0x04` | initialise | none |
| `FG` | firmware version | version string |
| `ESC 0x15` | loaded tools (Cameo 4+) | tool ids |

## Job sequence: "classic" family (Portrait, Portrait 2, Cameo 1/2)

```
ESC 04            init
FG                firmware query (completes init)
FW300             media code (300 = custom)
!<1..10>          speed
FX<1..33>         force
FC<su>            blade offset (18 = 0.9 mm). FC0 for pens
[J1, TF<d>,1]     AutoBlade depth (Portrait 2: J1 must precede TF)
FY1               track enhancing off (FY0 = on)
FN0, TB50,0       orientation reset, portrait
FE0,0             don't lift between paths
\0,0              cutting area upper-left
Z<y>,<x>          cutting area lower-right
L0                line type solid
FE0,0
FF0,0,0           sharpen corners off
M<y>,<x> …        move (tool up)
D<y>,<x> …        draw (tool down)
H                 home      (or: M<ymax>,0 then SO0 to feed out and set a new origin)
```

## Not implemented yet

- **cameo3 family:** commands carry a tool-holder suffix (`!5,1`, `FX10,1`, `FC0,18,1`, `FE0,1`, `FF…,1`), and the tool is selected with `J1`/`J2`.
- **cameo4 family:** cameo3 plus `TJ<n>` acceleration, settings sent twice, `TG<n>` mat selection, and `ESC 0x15` tool detection.
- **Registration marks (print & cut):** `TB99`, `TB51..55`, `TB123,…`.
