import { useCallback, useRef, useState } from 'react';
import { buzz } from '@/lib/haptics';
import { shareInvite, textInvite } from '@/lib/sendInvite';

/** Someone invited. Only a contact has a name; the share sheet doesn't say who it went to. */
export type Guest = { name: string | null };

/** Sends invites and remembers who's been asked while the screen is open. */
export function useInvites(username: string | null | undefined) {
  const [guests, setGuests] = useState<Guest[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);

  const send = useCallback(async (ask: () => Promise<Guest | string | null>) => {
    if (sending.current) return;
    sending.current = true;
    buzz.tick();
    setBusy(true);
    setError(null);
    try {
      const sent = await ask();
      if (typeof sent === 'string') setError(sent);
      else if (sent) setGuests((current) => [...current, sent]);
    } catch {
      buzz.error();
      setError('that didn’t open. try sharing your link instead.');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }, []);

  const share = useCallback(
    () => send(async () => ((await shareInvite(username)) ? { name: null } : null)),
    [send, username]
  );

  const text = useCallback(
    () =>
      send(async () => {
        const result = await textInvite(username);
        if (result.status === 'opened') return { name: result.name || null };
        if (result.status === 'denied') return 'good eats can’t open your contacts. share your link instead.';
        if (result.status === 'no-number') {
          return `${result.name.toLowerCase() || 'that contact'} has no phone number saved. share your link instead.`;
        }
        return null;
      }),
    [send, username]
  );

  return { guests, busy, error, share, text };
}
