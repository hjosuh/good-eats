import { useCallback, useEffect, useRef, useState } from 'react';
import { nearbySpots } from '@/lib/geocode';
import { boxAround, closestSpots, type PinnedPlace, type Point } from '@/lib/places';
import { userPoint } from '@/lib/userLocation';

/** How far to look, and how far a suggestion may be: a couple of blocks, allowing for a rough position. */
const REACH_METERS = 350;
const SHOWN = 6;

export type Nearby = { spots: PinnedPlace[]; point: Point | null; refresh: () => void };

/**
 * Places to eat around the person, looked up each time `active` turns on. `quiet` only looks if location is already
 * allowed; `open` may ask for it the first time. Any failure just means no suggestions: searching still works.
 */
export function useNearbySpots(active: boolean, mode: 'quiet' | 'open' = 'quiet'): Nearby {
  const [spots, setSpots] = useState<PinnedPlace[]>([]);
  const [point, setPoint] = useState<Point | null>(null);
  const controller = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    controller.current?.abort();
    const mine = new AbortController();
    controller.current = mine;
    const found = await userPoint(mode);
    if (mine.signal.aborted) return;
    if (!found.ok) {
      setPoint(null);
      setSpots([]);
      return;
    }
    setPoint(found.point);
    // Keep the last spots on screen meanwhile, but only those still around here.
    setSpots((last) => closestSpots(last, found.point, SHOWN, REACH_METERS));
    try {
      const all = await nearbySpots(boxAround(found.point, REACH_METERS), mine.signal);
      if (!mine.signal.aborted) setSpots(closestSpots(all, found.point, SHOWN, REACH_METERS));
    } catch {
      // Suggestions are a shortcut; without them the search still works.
    }
  }, [mode]);

  useEffect(() => {
    if (active) refresh();
    return () => controller.current?.abort();
  }, [active, refresh]);

  return { spots, point, refresh };
}
