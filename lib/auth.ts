import { Platform } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import { makeRedirectUri } from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import type { User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';

WebBrowser.maybeCompleteAuthSession();

export const authRedirectTo = makeRedirectUri({ scheme: 'goodeats', path: 'auth-callback' });

export class AuthCancelled extends Error {
  constructor() {
    super('sign-in cancelled');
  }
}

/** Supabase returns tokens in the fragment (implicit flow) and errors in either part. */
function redirectParams(url: string) {
  const params: Record<string, string> = {};
  const [, afterQuery = ''] = url.split('?');
  const [, fragment = ''] = url.split('#');
  for (const part of [afterQuery.split('#')[0], fragment]) {
    for (const pair of part.split('&')) {
      if (!pair) continue;
      const [key, value = ''] = pair.split('=');
      params[decodeURIComponent(key)] = decodeURIComponent(value.replace(/\+/g, ' '));
    }
  }
  return params;
}

export async function createSessionFromUrl(url: string) {
  const params = redirectParams(url);
  if (params.error) throw new Error(params.error_description ?? params.error);
  const { access_token, refresh_token } = params;
  if (!access_token) return null;
  const { data, error } = await supabase.auth.setSession({ access_token, refresh_token });
  if (error) throw error;
  return data.session;
}

async function signInWithOAuthBrowser(provider: 'google' | 'apple') {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: authRedirectTo, skipBrowserRedirect: true },
  });
  if (error) throw error;

  const result = await WebBrowser.openAuthSessionAsync(data?.url ?? '', authRedirectTo);
  if (result.type !== 'success') throw new AuthCancelled();
  return createSessionFromUrl(result.url);
}

export function signInWithGoogle() {
  return signInWithOAuthBrowser('google');
}

export async function isNativeAppleAvailable() {
  if (Platform.OS !== 'ios') return false;
  return AppleAuthentication.isAvailableAsync();
}

export async function signInWithApple() {
  if (!(await isNativeAppleAvailable())) return signInWithOAuthBrowser('apple');

  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
    });
  } catch (err) {
    if ((err as { code?: string }).code === 'ERR_REQUEST_CANCELED') throw new AuthCancelled();
    throw err;
  }
  if (!credential.identityToken) throw new Error('apple did not return an identity token.');

  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: 'apple',
    token: credential.identityToken,
  });
  if (error) throw error;

  // Apple only shares the name on the very first authorization.
  const fullName = [credential.fullName?.givenName, credential.fullName?.familyName]
    .filter(Boolean)
    .join(' ');
  if (fullName) {
    await supabase.auth.updateUser({ data: { full_name: fullName } });
    if (data.user) {
      await supabase
        .from('profiles')
        .update({ display_name: fullName })
        .eq('id', data.user.id)
        .eq('display_name', 'New Eater');
    }
  }
  return data.session;
}

/** Accepts "+1 (555) 123-4567"-style input and returns E.164, or null if it can't be. */
export function toE164(countryCode: string, number: string) {
  const cc = countryCode.replace(/\D/g, '');
  const digits = number.replace(/\D/g, '');
  if (!cc || digits.length < 6) return null;
  return `+${cc}${digits}`;
}

export async function sendPhoneCode(phone: string) {
  const { error } = await supabase.auth.signInWithOtp({ phone });
  if (!error) return;
  if (/provider/i.test(error.message)) {
    console.warn('SMS provider error', error.message);
    throw new Error('we couldn’t text that number right now. try again in a bit.');
  }
  throw error;
}

export async function verifyPhoneCode(phone: string, token: string) {
  const { data, error } = await supabase.auth.verifyOtp({ phone, token, type: 'sms' });
  if (error) throw error;
  return data.session;
}

/**
 * Permanently deletes the signed-in account and everything in it. Apple accounts on iOS re-confirm
 * with Apple first so the server can revoke the app's Sign in with Apple tokens too.
 */
export async function deleteAccount(user: User) {
  const providers: unknown = user.app_metadata?.providers ?? [user.app_metadata?.provider];
  const usesApple = Array.isArray(providers) && providers.includes('apple');
  let appleCode: string | undefined;
  if (usesApple && (await isNativeAppleAvailable())) {
    try {
      const credential = await AppleAuthentication.signInAsync({ requestedScopes: [] });
      appleCode = credential.authorizationCode ?? undefined;
    } catch (err) {
      if ((err as { code?: string }).code === 'ERR_REQUEST_CANCELED') throw new AuthCancelled();
      throw err;
    }
  }

  const { data, error } = await supabase.functions.invoke<{ deleted: boolean }>('delete-account', {
    body: appleCode ? { apple_authorization_code: appleCode } : {},
  });
  if (error) {
    const context = (error as { context?: Response }).context;
    const body = context && typeof context.json === 'function' ? await context.json().catch(() => null) : null;
    throw new Error(body?.error || 'could not delete your account. please try again.');
  }
  if (!data?.deleted) throw new Error('could not delete your account. please try again.');
}
