import 'react-native-url-polyfill/auto';
import { AppState, Platform } from 'react-native';
import { createClient } from '@supabase/supabase-js';
import { readSavedSession, sessionStorageKey } from '@/lib/savedSession';
import { sessionGuardedFetch } from '@/lib/sessionFetch';
import { authStorage } from '@/lib/storage';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    'Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY. Copy .env.example to .env.'
  );
}

let signedIn = false;

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: authStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
  global: {
    fetch: sessionGuardedFetch({
      fetch: (input, init) => fetch(input, init),
      anonKey: supabaseAnonKey,
      isSignedIn: () => signedIn,
      recoverToken: recoverAccessToken,
    }),
  },
});

/** The session stored on this phone, whether or not it could be renewed just now. */
export async function savedSession() {
  const key = sessionStorageKey(supabaseUrl);
  return key ? readSavedSession(await authStorage.getItem(key).catch(() => null)) : null;
}

supabase.auth.onAuthStateChange((event, session) => {
  if (session || event === 'SIGNED_OUT') signedIn = Boolean(session);
});
// With no connection auth-js starts out saying nobody is signed in; the stored session says otherwise.
savedSession().then((saved) => {
  if (saved) signedIn = true;
});

async function recoverAccessToken() {
  // After a failed refresh, auth-js replays that failure for 60s instead of asking the server
  // again. Clear it so this one attempt really retries.
  const auth = supabase.auth as unknown as { lastRefreshFailure?: unknown };
  if ('lastRefreshFailure' in auth) auth.lastRefreshFailure = null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

if (Platform.OS !== 'web') {
  // auth-js can't tell when a native app is in the foreground, so refresh only while it's active,
  // and straight away on resume instead of on a timer that was frozen in the background.
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

/** Storage RLS reads the user id and eaten-on date from the first two folders. */
export function postPhotoPath(userId: string, eatenOn: string, postId: string, kind: 'food' | 'selfie') {
  return `${userId}/${eatenOn}/${postId}-${kind}.jpg`;
}