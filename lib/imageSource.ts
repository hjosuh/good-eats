/**
 * An expo-image source for a signed storage URL that keeps its disk cache across sessions. Signed URLs carry a new
 * token every time they're signed (each app launch, or hourly), so caching by the full URL re-downloads every photo
 * after a restart. The path before `?` names the file and never changes, so it's the cache key. Access is still
 * checked: only someone allowed to read the plate gets its path in the first place.
 */
export function signedSource(uri: string): { uri: string; cacheKey: string } {
  const q = uri.indexOf('?');
  return { uri, cacheKey: q === -1 ? uri : uri.slice(0, q) };
}

/**
 * Where a plate photo's small copy lives: `<user>/<day>/<post>-food.jpg` → `<user>/<day>/<post>-food-thumb.jpg`.
 * Same folder, so the same storage rules cover it. Grids and strips load these instead of the full photo.
 */
export function thumbPath(path: string): string {
  return /\.jpe?g$/i.test(path) ? path.replace(/\.jpe?g$/i, '-thumb.jpg') : `${path}-thumb.jpg`;
}
