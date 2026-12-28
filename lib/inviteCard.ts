type Drawer = (username: string) => Promise<string | null>;
let drawer: Drawer | null = null;

/** `InviteCardHost` offers to draw while it's mounted. */
export function drawInviteCardsWith(next: Drawer | null) {
  drawer = next;
}

const MAX_MS = 2500;

/** A picture of this foodie's invite, as a file address, or null when it can't be made in time. An invite never waits on it. */
export async function inviteCard(username: string | null): Promise<string | null> {
  if (!username || !drawer) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), MAX_MS);
    });
    return await Promise.race([drawer(username), late]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
