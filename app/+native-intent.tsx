import { inviteFromUrl, isInviteUrl, setPendingInvite } from '@/lib/invite';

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
