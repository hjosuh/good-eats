/** Where things go in a grid of square tiles, and how a list of photos is rearranged. Pure, so tests can load it. */
export type Grid = { columns: number; tile: number; gap: number };

export function slotOrigin(slot: number, { columns, tile, gap }: Grid) {
  'worklet';
  return { x: (slot % columns) * (tile + gap), y: Math.floor(slot / columns) * (tile + gap) };
}

/** The slot a tile belongs in when its top left corner is at x, y: the nearest of the first `count`. */
export function slotAt(x: number, y: number, count: number, { columns, tile, gap }: Grid) {
  'worklet';
  const step = tile + gap;
  if (count < 1 || step <= 0) return 0;
  const column = Math.max(0, Math.min(columns - 1, Math.round(x / step)));
  const row = Math.max(0, Math.min(Math.floor((count - 1) / columns), Math.round(y / step)));
  return Math.min(count - 1, row * columns + column);
}

/** Moves one photo to a slot and shifts the ones in between. The same list comes back when nothing moves. */
export function movePhoto(photos: string[], path: string, to: number): string[] {
  const from = photos.indexOf(path);
  const slot = Math.max(0, Math.min(photos.length - 1, to));
  if (from < 0 || from === slot) return photos;
  const next = photos.filter((p) => p !== path);
  next.splice(slot, 0, path);
  return next;
}

/**
 * Adds photo `at` of a batch that uploads side by side, so they line up in the order they were picked and not the
 * order they finished. `batch` holds the paths that are done, with gaps for the rest.
 */
export function insertPicked(photos: string[], batch: readonly (string | undefined)[], at: number): string[] {
  const path = batch[at];
  if (!path || photos.includes(path)) return photos;
  const next = [...photos];
  for (let i = at - 1; i >= 0; i--) {
    const spot = photos.indexOf(batch[i] ?? '');
    if (spot >= 0) {
      next.splice(spot + 1, 0, path);
      return next;
    }
  }
  for (let i = at + 1; i < batch.length; i++) {
    const spot = photos.indexOf(batch[i] ?? '');
    if (spot >= 0) {
      next.splice(spot, 0, path);
      return next;
    }
  }
  next.push(path);
  return next;
}
