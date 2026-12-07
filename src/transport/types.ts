/** A byte pipe to a cutter: real (WebUSB, later Web Bluetooth) or simulated. */
export interface Transport {
  readonly kind: "webusb" | "simulator";
  readonly vendorId: number;
  readonly productId: number;
  readonly productName: string;
  /** Send bytes. Resolves once the device has accepted them (USB flow control). */
  write(bytes: Uint8Array): Promise<void>;
  /**
   * Discard anything already received, send `bytes`, then wait for one
   * ETX-terminated response. Resolves to null on timeout.
   */
  query(bytes: Uint8Array, timeoutMs?: number): Promise<Uint8Array | null>;
  close(): Promise<void>;
  /** Raw traffic hook for logs. */
  onTraffic?: (dir: "tx" | "rx", bytes: Uint8Array) => void;
  /** Called if the device goes away (unplugged). */
  onDisconnect?: () => void;
}

export type ConnectErrorKind =
  | "unsupported-browser" // no navigator.usb
  | "insecure-context" // not https / localhost
  | "cancelled" // user closed the chooser
  | "access-denied" // OS permissions (Linux udev, Windows driver)
  | "claim-failed" // another driver/app holds the interface (Linux usblp, Silhouette Studio, Windows usbprint)
  | "no-interface" // device lacks the expected bulk endpoints
  | "unknown";

export class ConnectError extends Error {
  constructor(
    public readonly kind: ConnectErrorKind,
    message: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = "ConnectError";
  }
}
