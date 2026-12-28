import { AppState, Linking, Platform, Share } from 'react-native';
import { canInvite, inviteToSend, textMessageUrl } from '@/lib/invite';
import { pickContact } from '@/lib/pickContact';
import { supabase } from '@/lib/supabase';

const ios = Platform.OS === 'ios';

export const canTextContacts = Platform.OS !== 'web';

const LINK_MS = 2500;
let known: { username: string; link: string } | null = null;

/**
 * This foodie's invite link. Its preview is a card with their photo, drawn by the server (invite-page/ and
 * supabase/functions/invite-card). Offline or slow, the plain download page goes out instead: an invite never waits long.
 */
export async function myInvite(username: string | null | undefined): Promise<string> {
  const from = canInvite(username) ? username : null;
  if (!from) return inviteToSend(null, null);
  if (known?.username === from) return known.link;
  let personal: unknown = null;
  const giveUp = new AbortController();
  const timer = setTimeout(() => giveUp.abort(), LINK_MS);
  try {
    const { data, error } = await supabase.rpc('my_invite_link').abortSignal(giveUp.signal);
    if (error) console.warn('Could not get your invite link:', error.message);
    personal = data;
  } catch (err) {
    console.warn('Could not get your invite link:', err);
  } finally {
    clearTimeout(timer);
  }
  const link = inviteToSend(from, personal);
  if (link === personal) known = { username: from, link };
  return link;
}

/** Resolves once the person is back from another app, or soon after if they never left. */
function whenBack(): Promise<void> {
  return new Promise((resolve) => {
    let left = AppState.currentState !== 'active';
    const finish = () => {
      clearTimeout(timer);
      listener.remove();
      resolve();
    };
    const listener = AppState.addEventListener('change', (state) => {
      if (state !== 'active') left = true;
      else if (left) finish();
    });
    const timer = setTimeout(() => {
      if (!left) finish();
    }, 1500);
  });
}

/**
 * Opens the share sheet with an invite, and says whether it went out. Only the link is sent, with no words or picture
 * beside it, because Messages gives each of those a bubble of its own.
 */
export async function shareInvite(username: string | null | undefined): Promise<boolean> {
  const link = await myInvite(username);
  const result = await Share.share(ios ? { url: link } : { message: link });
  // iPhone says when the sheet was closed without sending. Android can't tell, so it counts every time.
  if (result.action === Share.dismissedAction) return false;
  if (Platform.OS === 'android') await whenBack();
  return true;
}

export type TextedInvite = { status: 'opened'; name: string } | { status: 'closed' | 'denied' } | { status: 'no-number'; name: string };

/**
 * Picks someone from contacts and opens a text to them with the invite written. They press send themselves, and
 * neither phone says whether they did, so coming back counts.
 */
export async function textInvite(username: string | null | undefined): Promise<TextedInvite> {
  const contact = await pickContact();
  if (!contact) return { status: 'closed' };
  if (contact === 'denied') return { status: 'denied' };
  if (!contact.number) return { status: 'no-number', name: contact.name };
  await Linking.openURL(textMessageUrl(contact.number, await myInvite(username), ios));
  await whenBack();
  return { status: 'opened', name: contact.name };
}
