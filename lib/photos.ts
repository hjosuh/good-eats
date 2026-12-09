import { supabase } from '@/lib/supabase';

const TTL_SECONDS = 3600;
const cache = new Map<string, { url: string; reuseUntil: number }>();

/**
 * Signs many storage paths in one request; missing or failed paths are absent from the map.
 * URLs are reused until shortly before they expire so images don't re-download and
 * re-fade every time a screen refocuses.
 */
export async function signPaths(
  paths: (string | null | undefined)[],
  bucket: 'food-posts' | 'post-reactions' = 'food-posts'
) {
  const now = Date.now();
  const out = new Map<string, string>();
  const missing: string[] = [];
  for (const path of new Set(paths.filter((p): p is string => !!p))) {
    const hit = cache.get(`${bucket}/${path}`);
    if (hit && hit.reuseUntil > now) out.set(path, hit.url);
    else missing.push(path);
  }
  if (!missing.length) return out;
  const { data, error } = await supabase.storage.from(bucket).createSignedUrls(missing, TTL_SECONDS);
  if (error) throw error;
  const reuseUntil = now + (TTL_SECONDS - 600) * 1000;
  for (const row of data ?? []) {
    if (row.path && row.signedUrl) {
      out.set(row.path, row.signedUrl);
      cache.set(`${bucket}/${row.path}`, { url: row.signedUrl, reuseUntil });
    }
  }
  return out;
}

export function clearSignedUrlCache() {
  cache.clear();
}
