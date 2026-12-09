const SONG_LINK =
  /^https:\/\/music\.apple\.com\/([a-z]{2})\/(album|song)\/(?:[^/?#]+\/)?([0-9]+)(?:\?i=([0-9]+))?$/;

/** The iTunes lookup request for a saved Apple Music song link, in the storefront the link came from. */
export function previewLookupUrl(appleMusicUrl: string | null | undefined): string | null {
  const match = SONG_LINK.exec(appleMusicUrl ?? '');
  if (!match) return null;
  const [, country, kind, pathId, trackId] = match;
  const id = kind === 'album' ? trackId : pathId;
  if (!id) return null;
  return `https://itunes.apple.com/lookup?id=${id}&country=${country.toUpperCase()}`;
}

function appleHosted(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      !url.port &&
      !url.username &&
      (url.hostname === 'apple.com' || url.hostname.endsWith('.apple.com'))
    );
  } catch {
    return false;
  }
}

/** The 30 second preview clip from an iTunes lookup response, if Apple serves one. */
export function parsePreviewUrl(body: unknown): string | null {
  const results = (body as { results?: unknown } | null)?.results;
  if (!Array.isArray(results)) return null;
  for (const item of results) {
    const preview = (item as { previewUrl?: unknown } | null)?.previewUrl;
    if (typeof preview === 'string' && preview.length <= 2048 && appleHosted(preview)) return preview;
  }
  return null;
}

const previews = new Map<string, Promise<string | null>>();

/** Looks up (once per song) the preview clip Apple serves for a post's song. */
export function fetchPreviewUrl(appleMusicUrl: string): Promise<string | null> {
  const lookup = previewLookupUrl(appleMusicUrl);
  if (!lookup) return Promise.resolve(null);
  let pending = previews.get(lookup);
  if (!pending) {
    pending = fetch(lookup)
      .then(async (response) => {
        if (!response.ok) throw new Error('lookup failed');
        // Like search, lookup answers with a text/javascript content type.
        return parsePreviewUrl(JSON.parse(await response.text()));
      })
      .catch(() => {
        previews.delete(lookup);
        return null;
      });
    previews.set(lookup, pending);
  }
  return pending;
}

type Box = { key: string; top: number; height: number };

/**
 * The item that owns the viewport: the one showing the largest share of itself (or of the screen,
 * for items taller than it), as long as that is at least `min`.
 */
export function mostVisible(items: Box[], viewTop: number, viewHeight: number, min = 0.6): string | null {
  let best: string | null = null;
  let bestShare = 0;
  for (const item of items) {
    if (item.height <= 0) continue;
    const overlap =
      Math.min(item.top + item.height, viewTop + viewHeight) - Math.max(item.top, viewTop);
    if (overlap <= 0) continue;
    const share = overlap / Math.min(item.height, viewHeight);
    if (share > bestShare) {
      best = item.key;
      bestShare = share;
    }
  }
  return bestShare >= min ? best : null;
}
