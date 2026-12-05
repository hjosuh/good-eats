import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import { authStorage } from '@/lib/storage';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    'Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY. Copy .env.example to .env.'
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: authStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

/** Storage RLS reads the user id and eaten-on date from the first two folders. */
export function postPhotoPath(userId: string, eatenOn: string, postId: string, kind: 'food' | 'selfie') {
  return `${userId}/${eatenOn}/${postId}-${kind}.jpg`;
}

export async function signedFoodUrl(path: string | null | undefined, expiresIn = 3600) {
  if (!path) return null;
  const { data, error } = await supabase.storage.from('food-posts').createSignedUrl(path, expiresIn);
  if (error) {
    console.warn('signed url error', error.message);
    return null;
  }
  return data.signedUrl;
}
