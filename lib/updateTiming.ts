/** Shorter trips out of the app (a share sheet, a map, a song link) never restart it. */
export const MIN_AWAY_MS = 60_000;
/** Once someone has been back this long they're using the app, so the update waits for their next return. */
export const SETTLED_MS = 5_000;

/** Whether coming back to the app may restart it into a newer update, without losing anything on screen. */
export function mayRestart(now: {
  /** How long the app was in the background. */
  awayMs: number;
  /** How long it has been open again. */
  backMs: number;
  /** On one of the main tabs, not a screen opened from them (the camera, a review, a form). */
  onTabs: boolean;
  /** A sheet or a plate is open, or the keyboard is up. */
  busy: boolean;
}): boolean {
  return now.awayMs >= MIN_AWAY_MS && now.backMs <= SETTLED_MS && now.onTabs && !now.busy;
}
