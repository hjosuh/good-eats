import { parseSongResults, storefront, type Song } from './postMetadata';

function deviceLocale() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {
    return undefined;
  }
}

/** Searches the public Apple Music (iTunes) catalog. No account or key is needed. */
export async function searchSongs(term: string, signal?: AbortSignal): Promise<Song[]> {
  const query = term.trim();
  if (!query) return [];
  const url =
    `https://itunes.apple.com/search?term=${encodeURIComponent(query)}` +
    `&media=music&entity=song&limit=25&country=${storefront(deviceLocale())}`;
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('song search is unavailable right now.');
  // The endpoint answers with a text/javascript content type, so decode the body ourselves.
  return parseSongResults(JSON.parse(await response.text()));
}
