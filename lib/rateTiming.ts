/** Plates someone has posted before we ask them to rate the app. */
export const RATE_AFTER_PLATES = 3;
/** About three months. iPhones also stop showing the popup after three times in a year. */
export const RATE_EVERY_MS = 90 * 24 * 60 * 60 * 1000;

/** Whether it's time to ask for an App Store rating. `lastAsked` is null when this phone never has. */
export function timeToAskForRating(plates: number, lastAsked: number | null, now: number): boolean {
  if (plates < RATE_AFTER_PLATES) return false;
  if (lastAsked === null || !Number.isFinite(lastAsked)) return true;
  // A clock that was set ahead and then fixed shouldn't put the next ask off for years.
  if (lastAsked > now) return true;
  return now - lastAsked >= RATE_EVERY_MS;
}
