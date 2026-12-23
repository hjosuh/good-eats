import type { Session } from '@supabase/supabase-js';

/** Where supabase-js keeps the session for a project, from its default naming. */
export function sessionStorageKey(supabaseUrl: string): string | null {
  const host = /^https?:\/\/([^/:?#]+)/i.exec(supabaseUrl.trim())?.[1];
  return host ? `sb-${host.split('.')[0]}-auth-token` : null;
}

/**
 * The session kept on the phone, even if its access token has run out. auth-js reports "no session" when it can't
 * reach the server to renew an expired one, though the person never signed out; it deletes the stored copy only when
 * the session is really over.
 */
export function readSavedSession(raw: string | null): Session | null {
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw) as Partial<Session> | null;
    if (!saved || typeof saved !== 'object') return null;
    if (!saved.access_token || !saved.refresh_token || typeof saved.user?.id !== 'string') return null;
    return saved as Session;
  } catch {
    return null;
  }
}
