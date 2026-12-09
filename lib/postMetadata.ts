export function appleMusicUrl(value: string): string | null {
  if (!value.trim()) return null;
  const message = 'paste an apple music song link (share song > copy link).';
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error(message);
  }
  if (
    url.protocol !== 'https:' || url.hostname !== 'music.apple.com' ||
    url.port || url.username || url.password ||
    !/^\/[a-z]{2}\/(album|song)\/(?:[^/?#]+\/)?[0-9]+$/.test(url.pathname)
  ) {
    throw new Error(message);
  }
  const track = url.searchParams.get('i');
  if (url.pathname.includes('/album/') && (!track || !/^[0-9]+$/.test(track))) {
    throw new Error(message);
  }
  const result = `https://music.apple.com${url.pathname}${url.pathname.includes('/album/') ? `?i=${track}` : ''}`;
  if (result.length > 2048) throw new Error(message);
  return result;
}

export type Song = {
  url: string;
  title: string;
  artist: string;
  artworkUrl: string | null;
};

const ARTWORK_HOST = /^https:\/\/([a-z0-9-]+\.)*mzstatic\.com\/\S+$/;

function clip(value: unknown, max: number): string {
  return typeof value === 'string' ? Array.from(value.trim()).slice(0, max).join('') : '';
}

/**
 * Turns an iTunes Search API response into songs that satisfy the `posts` table constraints:
 * canonical song links, 160 character names, and Apple-hosted artwork only.
 */
export function parseSongResults(body: unknown): Song[] {
  const results = (body as { results?: unknown } | null)?.results;
  if (!Array.isArray(results)) return [];
  const songs: Song[] = [];
  const seen = new Set<string>();
  for (const item of results) {
    if (!item || typeof item !== 'object') continue;
    const { trackName, artistName, trackViewUrl, artworkUrl100, kind } = item as Record<string, unknown>;
    if (kind !== undefined && kind !== 'song') continue;
    const title = clip(trackName, 160);
    const artist = clip(artistName, 160);
    if (!title || !artist || typeof trackViewUrl !== 'string') continue;
    let url: string | null;
    try {
      url = appleMusicUrl(trackViewUrl);
    } catch {
      continue;
    }
    const key = `${title}|${artist}`.toLowerCase();
    if (!url || seen.has(key)) continue;
    seen.add(key);
    const artwork =
      typeof artworkUrl100 === 'string' ? artworkUrl100.replace(/\/100x100bb\.jpg$/, '/240x240bb.jpg') : '';
    songs.push({
      url,
      title,
      artist,
      artworkUrl: artwork.length <= 512 && ARTWORK_HOST.test(artwork) ? artwork : null,
    });
  }
  return songs;
}

/** The two-letter storefront the iTunes catalog should be searched in, taken from a locale tag. */
export function storefront(locale?: string): string {
  const region = /[-_]([A-Za-z]{2})(?=$|[-_])/.exec(locale ?? '')?.[1];
  return (region ?? 'US').toUpperCase();
}
