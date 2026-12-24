const USERNAME = /^[a-z0-9_]{3,24}$/;
const INVITE_PATH = /^(?:[a-z][a-z0-9+.-]*:)?\/*invite(?:\/([^/?#]*))?\/?(?:[?#].*)?$/i;

/**
 * The page friends can get the app from on iPhone and Android. It lives in hourzn/good-eats-policy (get/index.html) and
 * holds the actual links.
 */
export const DOWNLOAD_PAGE = 'https://hourzn.github.io/good-eats-policy/get/';
/** The public TestFlight link. It only works on iPhones. */
export const TESTFLIGHT = 'https://testflight.apple.com/join/CtNGVHmZ';
/** Downloads the newest APK. Which one that is lives on the page (get/android/index.html), so this never goes stale. */
export const ANDROID_APK = `${DOWNLOAD_PAGE}android/`;

/**
 * How every invite says to get the app. Your phone can't tell which one a friend has, so until launch it gives both
 * links. On launch day, change this to DOWNLOAD_PAGE and send an update.
 */
export const GET_APP = `iphone: ${TESTFLIGHT}\nandroid: ${ANDROID_APK}`;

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
  return `come eat with me on good eats 🍽️\n${GET_APP}${add}`;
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
