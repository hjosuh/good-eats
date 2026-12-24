const USERNAME = /^[a-z0-9_]{3,24}$/;
const INVITE_PATH = /^(?:[a-z][a-z0-9+.-]*:)?\/*invite(?:\/([^/?#]*))?\/?(?:[?#].*)?$/i;

/**
 * The page friends can get the app from. It lives in hourzn/good-eats-policy (get/index.html), sorts out which phone
 * they have, and holds the actual links, so those can change without an app update. The App Store doesn't allow apps to
 * name other platforms or link to betas, so invites give only this page.
 */
export const DOWNLOAD_PAGE = 'https://hourzn.github.io/good-eats-policy/get/';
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

/** What gets shared: how to get the app and, with a username, who to add once inside. */
export function inviteMessage(username?: string | null): string {
  const add = username ? `\nthen add me: @${username}` : '';
  return `come eat with me on good eats 🍽️\n${DOWNLOAD_PAGE}${add}`;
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

// The sign-up step someone new still has ahead of them: their photo, then finding friends.
type WelcomeStep = 'photo' | 'friends';
let welcoming: WelcomeStep | null = null;

export function setWelcoming(next: WelcomeStep | null) {
  welcoming = next;
}

/** Where to land once signed in: the next sign-up step for someone new, the circle when an invite is waiting, else the feed. */
export function homeRoute() {
  if (welcoming === 'photo') return '/profile-photo?welcome=1' as const;
  if (welcoming === 'friends') return '/find-friends?welcome=1' as const;
  return pending !== null ? ('/(tabs)/manage' as const) : ('/(tabs)' as const);
}

export function onPendingInvite(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
