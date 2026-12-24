/** Single touches the phone can make. `lib/haptics.ts` maps each one to the real thing. */
export type Touch = 'soft' | 'tick' | 'tap' | 'pop' | 'success';
/** When each touch lands, in milliseconds from the start. */
export type Beat = readonly [at: number, touch: Touch];

/** Two quick raps, like knocking on a table: a nudge. */
export const KNOCK: readonly Beat[] = [
  [0, 'tap'],
  [110, 'tap'],
];

/** A short run up to a finish: your plate is posted. */
export const CELEBRATE: readonly Beat[] = [
  [0, 'soft'],
  [70, 'tick'],
  [140, 'pop'],
  [260, 'success'],
];

/** A knife through something: it bites, there's a breath, then the two halves come apart. Timed to the wrapped's slice. */
export const SLICE: readonly Beat[] = [
  [0, 'tick'],
  [60, 'tick'],
  [130, 'pop'],
  [430, 'tap'],
  [640, 'success'],
];

/** Plays each beat at its time. Call what it returns to drop the ones still to come. */
export function playBeats(beats: readonly Beat[], fire: (touch: Touch) => void): () => void {
  const timers: ReturnType<typeof setTimeout>[] = [];
  for (const [at, touch] of beats) {
    if (at <= 0) fire(touch);
    else timers.push(setTimeout(() => fire(touch), at));
  }
  return () => timers.forEach(clearTimeout);
}
