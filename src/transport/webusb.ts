/**
 * WebUSB transport for Silhouette/Graphtec cutters.
 *
 * The cutters are USB printer-class devices (class 7) with one bulk OUT and
 * one bulk IN endpoint. A background loop keeps one `transferIn` pending at
 * all times and assembles ETX-terminated responses into a queue. That way
 * a timed-out query can never leave a stray read that later steals someone
 * else's response.
 */

import { ETX } from "../core/gpgl";
import { USB_FILTERS } from "../core/machines";
import { ConnectError, type Transport } from "./types";

const PRINTER_CLASS = 7;

export function webUsbAvailable(): boolean {
  return typeof navigator !== "undefined" && "usb" in navigator;
}

interface Waiter {
  resolve: (msg: Uint8Array | null) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class WebUsbTransport implements Transport {
  readonly kind = "webusb" as const;
  onTraffic?: (dir: "tx" | "rx", bytes: Uint8Array) => void;
  onDisconnect?: () => void;

  private rx: number[] = [];
  private messages: Uint8Array[] = [];
  private waiters: Waiter[] = [];
  private closed = false;
  private readonly usbDisconnectHandler = (e: USBConnectionEvent) => {
    if (e.device === this.device) {
      this.closed = true;
      this.flushWaiters();
      this.onDisconnect?.();
    }
  };

  private constructor(
    private readonly device: USBDevice,
    private readonly interfaceNumber: number,
    private readonly epOut: number,
    private readonly epIn: number,
  ) {
    navigator.usb.addEventListener("disconnect", this.usbDisconnectHandler);
    void this.readLoop();
  }

  get vendorId() {
    return this.device.vendorId;
  }
  get productId() {
    return this.device.productId;
  }
  get productName() {
    return this.device.productName ?? `USB ${hex(this.device.vendorId)}:${hex(this.device.productId)}`;
  }

  /** Show Chrome's device chooser (must be called from a user gesture). */
  static async request(): Promise<WebUsbTransport> {
    if (!window.isSecureContext) {
      throw new ConnectError("insecure-context", "WebUSB needs a secure context: open the page over https:// or http://localhost.");
    }
    if (!webUsbAvailable()) {
      throw new ConnectError("unsupported-browser", "This browser has no WebUSB. Use Chrome, Edge, Brave or another Chromium browser.");
    }
    let device: USBDevice;
    try {
      device = await navigator.usb.requestDevice({ filters: USB_FILTERS });
    } catch (e) {
      throw new ConnectError("cancelled", "No device selected.", e);
    }
    return WebUsbTransport.open(device);
  }

  /** Re-open a device the user already granted (no chooser). */
  static async reconnect(): Promise<WebUsbTransport | null> {
    if (!webUsbAvailable()) return null;
    const devices = await navigator.usb.getDevices();
    const d = devices.find((d) => USB_FILTERS.some((f) => f.vendorId === d.vendorId));
    return d ? WebUsbTransport.open(d) : null;
  }

  static async open(device: USBDevice): Promise<WebUsbTransport> {
    try {
      await device.open();
    } catch (e) {
      throw new ConnectError(
        "access-denied",
        `Could not open the device (${errText(e)}). On Linux this is usually missing udev permissions. On Windows, the device needs the WinUSB driver.`,
        e,
      );
    }
    try {
      if (device.configuration === null) await device.selectConfiguration(1);
    } catch (e) {
      await device.close().catch(() => {});
      throw new ConnectError("access-denied", `Could not select USB configuration (${errText(e)}).`, e);
    }

    const cfg = device.configuration;
    const iface =
      cfg?.interfaces.find((i) => i.alternates.some((a) => a.interfaceClass === PRINTER_CLASS)) ?? cfg?.interfaces[0];
    const alt = iface?.alternates.find((a) => a.interfaceClass === PRINTER_CLASS) ?? iface?.alternates[0];
    const out = alt?.endpoints.find((ep) => ep.direction === "out" && ep.type === "bulk");
    const inn = alt?.endpoints.find((ep) => ep.direction === "in" && ep.type === "bulk");
    if (!iface || !alt || !out || !inn) {
      await device.close().catch(() => {});
      throw new ConnectError("no-interface", "Device does not expose the expected bulk IN/OUT endpoints. Is this really a cutter?");
    }

    try {
      await device.claimInterface(iface.interfaceNumber);
    } catch (e) {
      await device.close().catch(() => {});
      throw new ConnectError(
        "claim-failed",
        `Could not claim the cutter's USB interface (${errText(e)}). Something else is using it: on Linux the 'usblp' kernel driver, or another program such as Silhouette Studio or Inkscape.`,
        e,
      );
    }
    if (alt.alternateSetting !== 0) {
      await device.selectAlternateInterface(iface.interfaceNumber, alt.alternateSetting);
    }
    return new WebUsbTransport(device, iface.interfaceNumber, out.endpointNumber, inn.endpointNumber);
  }

  async write(bytes: Uint8Array): Promise<void> {
    if (this.closed) throw new Error("Device is closed");
    this.onTraffic?.("tx", bytes);
    const r = await this.device.transferOut(this.epOut, bytes as Uint8Array<ArrayBuffer>);
    if (r.status !== "ok") throw new Error(`USB write failed: ${r.status}`);
    if (r.bytesWritten !== bytes.length) throw new Error(`USB short write: ${r.bytesWritten}/${bytes.length}`);
  }

  async query(bytes: Uint8Array, timeoutMs = 2000): Promise<Uint8Array | null> {
    this.messages = [];
    this.rx = [];
    const response = new Promise<Uint8Array | null>((resolve) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w.resolve !== resolve);
        resolve(null);
      }, timeoutMs);
      this.waiters.push({ resolve, timer });
    });
    await this.write(bytes);
    return response;
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    navigator.usb.removeEventListener("disconnect", this.usbDisconnectHandler);
    this.flushWaiters();
    try {
      await this.device.releaseInterface(this.interfaceNumber);
    } catch {
      /* already gone */
    }
    await this.device.close().catch(() => {});
  }

  private async readLoop() {
    while (!this.closed) {
      let result: USBInTransferResult;
      try {
        result = await this.device.transferIn(this.epIn, 64);
      } catch {
        if (!this.closed) {
          // Device vanished or was closed underneath us.
          this.closed = true;
          this.flushWaiters();
          this.onDisconnect?.();
        }
        return;
      }
      if (result.status === "stall") {
        await this.device.clearHalt("in", this.epIn).catch(() => {});
        continue;
      }
      if (!result.data || result.data.byteLength === 0) continue;
      const chunk = new Uint8Array(result.data.buffer, result.data.byteOffset, result.data.byteLength);
      this.onTraffic?.("rx", chunk.slice());
      for (const b of chunk) {
        this.rx.push(b);
        if (b === ETX) {
          this.deliver(Uint8Array.from(this.rx));
          this.rx = [];
        }
      }
    }
  }

  private deliver(msg: Uint8Array) {
    const w = this.waiters.shift();
    if (w) {
      clearTimeout(w.timer);
      w.resolve(msg);
    } else {
      this.messages.push(msg); // unsolicited; kept until the next query clears it
    }
  }

  private flushWaiters() {
    for (const w of this.waiters) {
      clearTimeout(w.timer);
      w.resolve(null);
    }
    this.waiters = [];
  }
}

function hex(n: number) {
  return n.toString(16).padStart(4, "0");
}

function errText(e: unknown): string {
  if (e instanceof DOMException) return `${e.name}: ${e.message}`;
  if (e instanceof Error) return e.message;
  return String(e);
}
