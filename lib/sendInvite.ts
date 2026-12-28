import { AppState, Linking, Platform, Share } from 'react-native';
import { APP_STORE_LINK, canInvite, inviteMessage, storeInviteMessage, storeInviteText, textMessageUrl } from '@/lib/invite';
import { inviteCard } from '@/lib/inviteCard';
import { pickContact } from '@/lib/pickContact';

const ios = Platform.OS === 'ios';

export const canTextContacts = Platform.OS !== 'web';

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
 * Opens the share sheet with an invite, and says whether it went out. An iPhone sends a picture of the invite with the
 * App Store link written under it, or the link by itself when there's no picture. Other phones send the download page,
 * which works everywhere and brings its own picture.
 */
export async function shareInvite(username: string | null | undefined): Promise<boolean> {
  const from = canInvite(username) ? username : null;
  const picture = ios ? await inviteCard(from) : null;
  const result = await Share.share(
    picture
      ? { message: storeInviteMessage(from), url: picture }
      : ios
        ? { message: storeInviteText(from), url: APP_STORE_LINK }
        : { message: inviteMessage(from) }
  );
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
  const from = canInvite(username) ? username : null;
  await Linking.openURL(textMessageUrl(contact.number, ios ? storeInviteMessage(from) : inviteMessage(from), ios));
  await whenBack();
  return { status: 'opened', name: contact.name };
}
