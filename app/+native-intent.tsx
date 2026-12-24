import { inviteFromUrl, isInviteUrl, setPendingInvite } from '@/lib/invite';
import { startInviteStore } from '@/lib/inviteStore';

// Before the first link is read, so the invite it carries is saved too.
startInviteStore();

/** Sends invite links (`goodeats://invite/<username>`) to the circle screen with the foodie filled in. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    if (!isInviteUrl(path)) return path;
    const username = inviteFromUrl(path);
    if (username) setPendingInvite(username);
    return '/manage';
  } catch {
    return path;
  }
}
