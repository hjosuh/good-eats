import { useCallback, useEffect, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/contexts/AuthContext';
import { onPlatePosted } from '@/lib/plateQueue';
import { askForRatingIfDue } from '@/lib/rateUs';

/** Long enough to see your plate land on the feed first. */
const SETTLE_MS = 2000;

/** After you post, asks for an App Store rating once you're back on the feed, if one is due. Draws nothing itself. */
export function RateUs() {
  const userId = useAuth().user?.id;
  const justPosted = useRef(false);
  const focused = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const askSoon = useCallback(() => {
    clearTimeout(timer.current);
    if (!userId || !justPosted.current || !focused.current) return;
    timer.current = setTimeout(() => {
      justPosted.current = false;
      askForRatingIfDue(userId);
    }, SETTLE_MS);
  }, [userId]);

  useEffect(
    () =>
      onPlatePosted(() => {
        justPosted.current = true;
        askSoon();
      }),
    [askSoon]
  );

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      askSoon();
      return () => {
        focused.current = false;
        clearTimeout(timer.current);
      };
    }, [askSoon])
  );

  return null;
}
