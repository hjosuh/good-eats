/**
 * A PostgREST `or` filter that finds people by username or display name. Typed text is reduced to letters,
 * numbers, spaces and a few name characters, then quoted, so it can't add filters of its own.
 */
export function searchFilter(term: string): string {
  const clean = term
    .toLowerCase()
    .replace(/^@/, '')
    .replace(/[^\p{L}\p{N}_ .'-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  const handle = clean.replace(/[^a-z0-9_]/g, '');
  const parts = [`display_name.ilike."%${clean}%"`];
  if (handle) parts.unshift(`username.ilike."%${handle}%"`);
  return parts.join(',');
}
