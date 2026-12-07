/**
 * Unit conversions.
 *
 * Silhouette machines address positions in "Silhouette units" (SU):
 * 20 SU per millimetre (0.05 mm resolution). Everything above the
 * protocol layer works in millimetres; conversion happens only when
 * building GP-GL commands.
 */

export const SU_PER_MM = 20;
export const MM_PER_INCH = 25.4;

export function mmToSu(mm: number): number {
  return Math.round(mm * SU_PER_MM);
}

export function suToMm(su: number): number {
  return su / SU_PER_MM;
}

export function inchToMm(inch: number): number {
  return inch * MM_PER_INCH;
}

export function clamp(value: number, lo: number, hi: number): number {
  return Math.min(Math.max(value, lo), hi);
}
