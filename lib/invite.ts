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

// An invite as it can sit on a clipboard: the link the download page copies, the app link, or a whole invite message.
const INVITE_IN_TEXT =
  /(?:https:\/\/hourzn\.github\.io\/good-eats-policy\/get\/(?:android\/)?#|goodeats:\/\/invite\/)@?([a-z0-9_]{3,24})(?![a-z0-9_])/i;

/**
 * Who an invite found in copied text is from, or null when the text holds no Good Eats invite. The download page
 * copies the invite link when someone taps a download button, so it can be picked up again after the install.
 */
export function inviteFromText(text: string | null | undefined): string | null {
  if (!text || text.length > 2000) return null;
  const match = INVITE_IN_TEXT.exec(text);
  return match ? match[1].toLowerCase() : null;
}

/** A typed or pasted username as the server stores it, or null when it can't be one. */
export function cleanUsername(value: string): string | null {
  const username = value.trim().toLowerCase().replace(/^@/, '');
  return USERNAME.test(username) ? username : null;
}

/**
 * The link an invite carries. The foodie's username rides after the `#`, which browsers keep to themselves, so the
 * download page can offer "add @them" without the name reaching the web host.
 */
export function inviteLink(username?: string | null): string {
  const clean = username ? cleanUsername(username) : null;
  return clean ? `${DOWNLOAD_PAGE}#${clean}` : DOWNLOAD_PAGE;
}

/** What gets shared: how to get the app and, with a username, who to add once inside. */
export function inviteMessage(username?: string | null): string {
  const add = username ? `\nthen add me: @${username}` : '';
  return `come eat with me on good eats 🍽️\n${inviteLink(username)}${add}`;
}

/** Invites worth sending before the first plate: enough for a feed that isn't empty. */
export const INVITE_GOAL = 3;

// An invite opened before the circle screen can show it (cold start, signed out, onboarding).
let pending: string | null = null;
const listeners = new Set<() => void>();

/** Keeps the waiting invite somewhere that outlives the app closing (lib/inviteStore.ts). */
type InviteKeeper = { save(username: string): void; clear(): void };
let keeper: InviteKeeper | null = null;

export function keepInvitesWith(next: InviteKeeper | null) {
  keeper = next;
}

export function setPendingInvite(username: string) {
  pending = username;
  keeper?.save(username);
  listeners.forEach((listener) => listener());
}

/** An invite read back after the app was closed. A newer one opened since then wins. */
export function restorePendingInvite(username: string) {
  if (pending !== null) return;
  pending = username;
  listeners.forEach((listener) => listener());
}

// Long enough to install, sign up and come back the next day; after that an old link shouldn't surprise anyone.
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

/** A saved invite that is still fresh, or null. What lib/inviteStore.ts wrote: the username and when it was opened. */
export function readSavedInvite(raw: string | null, now: number): string | null {
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw) as { username?: unknown; at?: unknown } | null;
    if (!saved || typeof saved.username !== 'string' || typeof saved.at !== 'number') return null;
    if (now - saved.at > KEEP_MS || saved.at > now + KEEP_MS) return null;
    return cleanUsername(saved.username);
  } catch {
    return null;
  }
}

export function hasPendingInvite() {
  return pending !== null;
}

/** Who the waiting invite is from, leaving it waiting. */
export function peekPendingInvite(): string | null {
  return pending;
}

export function takePendingInvite(): string | null {
  const username = pending;
  pending = null;
  if (username !== null) keeper?.clear();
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
