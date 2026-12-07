/**
 * Machine profiles.
 *
 * One entry per supported cutter model. USB IDs and dimensions come from the
 * public protocol documentation in the inkscape-silhouette and py_silhouette
 * projects. They were read for reference; no code was copied.
 *
 * `status` is the honest truth about what we have verified on real hardware.
 * Please open a "machine test report" issue if you can confirm a model!
 */

export const GRAPHTEC_VENDOR_ID = 0x0b4d;

/**
 * Command-set family. Machines in the same family share an init/setup
 * sequence. Only "classic" is implemented so far.
 *  - classic: Portrait, Portrait 2, Cameo 1/2, SD. Plain `!n` / `FXn` commands.
 *  - cameo3:  Cameo 3. Tool-holder-suffixed commands (`FX5,1`).
 *  - cameo4:  Cameo 4/5, Portrait 3/4. Cameo3 plus doubled settings, `TJ` acceleration, mat select.
 */
export type MachineFamily = "classic" | "cameo3" | "cameo4";

export type VerificationStatus =
  | "verified" // a maintainer has cut with it using Swivel
  | "testing" // being tested right now
  | "untested"; // profile exists, nobody has confirmed it yet

export interface MachineProfile {
  id: string;
  name: string;
  vendorId: number;
  productId: number;
  family: MachineFamily;
  /** Usable cutting width across the carriage, mm. */
  widthMm: number;
  /** Maximum feed length (roll / no-mat), mm. */
  maxLengthMm: number;
  /** Speed setting range (machine units; classic machines use 1..10). */
  speedMax: number;
  /** Force setting range (machine units, 1..33 on most models). */
  pressureMax: number;
  /** Supports AutoBlade depth setting via `TF`. */
  autoBlade: boolean;
  /** Two tool holders (Cameo 3+). */
  dualCarriage: boolean;
  status: VerificationStatus;
}

const base = { vendorId: GRAPHTEC_VENDOR_ID, pressureMax: 33 } as const;

export const MACHINES: readonly MachineProfile[] = [
  { ...base, id: "portrait", name: "Silhouette Portrait", productId: 0x1123, family: "classic", widthMm: 206, maxLengthMm: 3000, speedMax: 10, autoBlade: false, dualCarriage: false, status: "untested" },
  { ...base, id: "portrait2", name: "Silhouette Portrait 2", productId: 0x1132, family: "classic", widthMm: 203, maxLengthMm: 3000, speedMax: 10, autoBlade: true, dualCarriage: false, status: "verified" },
  { ...base, id: "portrait3", name: "Silhouette Portrait 3", productId: 0x113a, family: "cameo4", widthMm: 203, maxLengthMm: 18290, speedMax: 30, autoBlade: true, dualCarriage: false, status: "untested" },
  { ...base, id: "portrait4", name: "Silhouette Portrait 4", productId: 0x113f, family: "cameo4", widthMm: 216, maxLengthMm: 18290, speedMax: 30, autoBlade: true, dualCarriage: false, status: "untested" },
  { ...base, id: "cameo", name: "Silhouette Cameo", productId: 0x1121, family: "classic", widthMm: 304, maxLengthMm: 3000, speedMax: 10, autoBlade: false, dualCarriage: false, status: "untested" },
  { ...base, id: "cameo2", name: "Silhouette Cameo 2", productId: 0x112b, family: "classic", widthMm: 304, maxLengthMm: 3000, speedMax: 10, autoBlade: false, dualCarriage: false, status: "untested" },
  { ...base, id: "cameo3", name: "Silhouette Cameo 3", productId: 0x112f, family: "cameo3", widthMm: 304.8, maxLengthMm: 3000, speedMax: 10, autoBlade: true, dualCarriage: true, status: "untested" },
  { ...base, id: "cameo4", name: "Silhouette Cameo 4", productId: 0x1137, family: "cameo4", widthMm: 304.8, maxLengthMm: 3000, speedMax: 30, autoBlade: true, dualCarriage: true, status: "untested" },
  { ...base, id: "cameo4plus", name: "Silhouette Cameo 4 Plus", productId: 0x1138, family: "cameo4", widthMm: 372, maxLengthMm: 3000, speedMax: 30, autoBlade: true, dualCarriage: true, status: "untested" },
  { ...base, id: "cameo4pro", name: "Silhouette Cameo 4 Pro", productId: 0x1139, family: "cameo4", widthMm: 609.6, maxLengthMm: 3000, speedMax: 30, autoBlade: true, dualCarriage: true, status: "untested" },
  { ...base, id: "cameo5", name: "Silhouette Cameo 5", productId: 0x1140, family: "cameo4", widthMm: 304.8, maxLengthMm: 3000, speedMax: 30, autoBlade: true, dualCarriage: true, status: "untested" },
];

export function findMachine(vendorId: number, productId: number): MachineProfile | undefined {
  return MACHINES.find((m) => m.vendorId === vendorId && m.productId === productId);
}

/** Families whose setup sequence the job planner can generate today. */
export const IMPLEMENTED_FAMILIES: readonly MachineFamily[] = ["classic"];

export function isFamilyImplemented(m: MachineProfile): boolean {
  return IMPLEMENTED_FAMILIES.includes(m.family);
}

/** WebUSB `requestDevice` filters for every Graphtec-vendor device. */
export const USB_FILTERS: USBDeviceFilter[] = [{ vendorId: GRAPHTEC_VENDOR_ID }];
