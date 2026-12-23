const USERNAME = /^[a-z0-9_]{3,24}$/;
const INVITE_PATH = /^(?:[a-z][a-z0-9+.-]*:)?\/*invite(?:\/([^/?#]*))?\/?(?:[?#].*)?$/i;

export const APP_STORE_URL = 'https://apps.apple.com/app/id6843276422';
/** Where invites send new people while the app is in beta. Swap for APP_STORE_URL once it's public. */
export const TESTFLIGHT_URL = 'https://testflight.apple.com/join/CtNGVHmZ';
export const GET_APP_URL = TESTFLIGHT_URL;

/** True for `goodeats://invite/<username>` (and the bare `/invite/<username>` path). */
export function isInviteUrl(url: string): boolean {
  return INVITE_PATH.test(url.trim());
}

/** The foodie an invite link points at, or null when the link is not a valid invite. */
export function inviteFromUrl(url: string): string | null {
  const match = INVITE_PATH.exec(url.trim());
  if (!match?.[1]) return null;
  let username: string;
  try {
    username = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  username = username.trim().toLowerCase().replace(/^@/, '');
  return USERNAME.test(username) ? username : null;
}

/** A web link (served by the `invite` edge function) that opens Good Eats on `username`'s invite. */
export function inviteLink(supabaseUrl: string, username: string): string {
  return `${supabaseUrl.replace(/\/+$/, '')}/functions/v1/invite?u=${encodeURIComponent(username)}`;
}

export function inviteMessage(username: string, link: string): string {
  // The app link comes first: the invite link only opens an installed app, so someone new who tapped it first on an
  // iPhone would hit a dead end.
  return (
    `eat with me on good eats — i'm @${username}\n\n` +
    `1. get good eats - for foodies on testflight: ${GET_APP_URL}\n` +
    `2. then tap to add me: ${link}`
  );
}

// An invite opened before the circle screen can show it (cold start, signed out, onboarding).
let pending: string | null = null;
const listeners = new Set<() => void>();

export function setPendingInvite(username: string) {
  pending = username;
  listeners.forEach((listener) => listener());
}

export function hasPendingInvite() {
  return pending !== null;
}

export function takePendingInvite(): string | null {
  const username = pending;
  pending = null;
  return username;
}

// Set while someone new still has the "find friends" step of sign-up ahead of them.
let welcoming = false;

export function setWelcoming(next: boolean) {
  welcoming = next;
}

/** Where to land once signed in: finding friends for someone new, the circle when an invite is waiting, else the feed. */
export function homeRoute() {
  if (welcoming) return '/find-friends?welcome=1' as const;
  return pending !== null ? ('/(tabs)/manage' as const) : ('/(tabs)' as const);
}

export function onPendingInvite(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
