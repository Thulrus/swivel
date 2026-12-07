# Connecting your cutter

Swivel talks to the cutter over **WebUSB**. That requires a Chromium-based browser (Chrome, Edge,
Brave, Opera) on a secure origin (the GitHub Pages site, or `http://localhost` in development).

Silhouette cutters identify as **USB printers** (interface class 7, bulk OUT `0x01`, bulk IN `0x82`).
Each OS has its own way of getting between the browser and a printer.

## Linux

Two one-time fixes:

1. **Permissions.** The device node `/dev/bus/usb/BBB/DDD` is usually `root:lp 0664`, so the browser can't write to it.
2. **The `usblp` kernel driver** binds to the cutter (it shows up as `/dev/usb/lpN`), and the browser then can't claim the interface.

[`udev/70-swivel.rules`](../udev/70-swivel.rules) fixes both:

```sh
sudo cp udev/70-swivel.rules /etc/udev/rules.d/
sudo udevadm control --reload-rules
# unplug + replug the cutter
```

Quick, temporary alternative (until the next replug or reboot):

```sh
sudo rmmod usblp
sudo chmod a+rw /dev/bus/usb/$(lsusb -d 0b4d: | awk '{print $2"/"substr($4,1,3)}')
```

Check the result:

```sh
lsusb -d 0b4d:                  # the cutter is listed
ls /dev/usb/                    # no lpN for the cutter any more
getfacl /dev/bus/usb/BBB/DDD    # your user has rw (via uaccess)
```

## Windows

Windows binds its `usbprint.sys` printer driver, which WebUSB can't use. Install **WinUSB** with
[Zadig](https://zadig.akeo.ie/): *Options → List All Devices*, select the Silhouette, choose
*WinUSB*, then *Replace Driver*.

While WinUSB is installed, Silhouette Studio may not see the cutter. To revert, open Device Manager →
the cutter → *Uninstall device* → tick *Attempt to remove the driver*, then replug.

## macOS / ChromeOS

These normally work with no setup. If claiming fails, quit Silhouette Studio and replug the cutter.

## Status

| Model | USB ID | Family | Status |
|---|---|---|---|
| Portrait | `0b4d:1123` | classic | untested |
| **Portrait 2** | `0b4d:1132` | classic | ✅ **verified** (Linux, Chrome 158, firmware "Portrait 2 V1.00") |
| Portrait 3 | `0b4d:113a` | cameo4 | not implemented yet |
| Portrait 4 | `0b4d:113f` | cameo4 | not implemented yet |
| Cameo / Cameo 2 | `0b4d:1121` / `112b` | classic | untested |
| Cameo 3 | `0b4d:112f` | cameo3 | not implemented yet |
| Cameo 4 / Plus / Pro / 5 | `0b4d:1137`–`1140` | cameo4 | not implemented yet |

Own one of these? Run the hardware test page (`/spike/` on the deployed site, or
`npm run dev` and open http://localhost:5173/spike/) and file a
[machine test report](../.github/ISSUE_TEMPLATE/machine-test-report.md).
