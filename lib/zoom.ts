/** A camera's zoom range relative to its 1x lens, with the ratios where it switches to another lens. */
export type ZoomRange = { min: number; max: number; lenses: number[] };

export const NO_ZOOM: ZoomRange = { min: 1, max: 1, lenses: [] };
// Past this, phone photos of a plate are mostly digital mush.
const PINCH_MAX = 10;
const MAX_STOPS = 4;

const tenth = (z: number) => Math.round(z * 10) / 10;

/** The quick zoom buttons a camera supports, like the Camera app's .5, 1, 2 and 3. */
export function zoomStops(range: ZoomRange): number[] {
  const stops = new Set<number>([1]);
  if (range.min < 0.95) stops.add(tenth(range.min));
  if (range.max >= 2) stops.add(2);
  for (const lens of range.lenses) {
    if (lens > 1.05 && lens <= range.max) stops.add(tenth(lens));
  }
  const sorted = [...stops].sort((a, b) => a - b);
  return sorted.length > MAX_STOPS ? sorted.slice(0, MAX_STOPS) : sorted;
}

/** Keeps a pinch inside what the camera can do. */
export function clampZoom(zoom: number, range: ZoomRange): number {
  return Math.min(Math.max(zoom, range.min), Math.min(range.max, PINCH_MAX));
}

/** The stop to highlight: the nearest one at or below the current zoom. */
export function activeStop(zoom: number, stops: number[]): number {
  let active = stops[0] ?? 1;
  for (const stop of stops) if (zoom >= stop - 0.05) active = stop;
  return active;
}

/** ".5", "1", "2" for buttons; "1.4" when pinched between stops. */
export function zoomLabel(zoom: number): string {
  const z = tenth(zoom);
  if (z < 1) return `.${Math.round(z * 10)}`;
  return Number.isInteger(z) ? String(z) : z.toFixed(1);
}
