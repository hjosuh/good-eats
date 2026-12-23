import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Chip } from '@/components/recs/kit';
import { makeStyles } from '@/contexts/ThemeContext';
import { space } from '@/constants/theme';
import { nearbySpots } from '@/lib/geocode';
import { boxAround, closestSpots, type PinnedPlace, type Point } from '@/lib/places';
import { canAskForLocation, userPoint } from '@/lib/userLocation';

/** How far to look, and how far a suggestion may be: a couple of blocks, allowing for a rough position. */
const REACH_METERS = 350;
const SHOWN = 6;

type Nearby = { spots: PinnedPlace[]; canAsk: boolean; locate: () => void };

/**
 * Places to eat around the person. While `active` it looks once by itself if location is already allowed; otherwise
 * `canAsk` says a tap could ask for it. Any failure just means no suggestions: the location search is still there.
 */
export function useNearbySpots(active: boolean): Nearby {
  const [spots, setSpots] = useState<PinnedPlace[]>([]);
  const [canAsk, setCanAsk] = useState(false);
  const controller = useRef<AbortController | null>(null);

  const look = useCallback(async (mode: 'quiet' | 'open') => {
    controller.current?.abort();
    const mine = new AbortController();
    controller.current = mine;
    const found = await userPoint(mode);
    if (mine.signal.aborted) return;
    setCanAsk(!found.ok && (await canAskForLocation()));
    if (!found.ok) return;
    const here: Point = found.point;
    try {
      const all = await nearbySpots(boxAround(here, REACH_METERS), mine.signal);
      if (!mine.signal.aborted) setSpots(closestSpots(all, here, SHOWN, REACH_METERS));
    } catch {
      // Suggestions are a shortcut; without them the search row still works.
    }
  }, []);

  useEffect(() => {
    if (active) look('quiet');
    return () => controller.current?.abort();
  }, [active, look]);

  const locate = useCallback(() => {
    look('open');
  }, [look]);
  return { spots, canAsk, locate };
}

/** Nearby places to eat as one-tap chips, under the plate's location row. */
export function NearbyChips({ nearby, onPick }: { nearby: Nearby; onPick: (place: PinnedPlace) => void }) {
  const styles = useStyles();
  if (nearby.canAsk) {
    return (
      <View style={styles.ask}>
        <Chip label="show spots near me" ios="location" md="my_location" onPress={nearby.locate} />
      </View>
    );
  }
  if (!nearby.spots.length) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      accessibilityLabel="spots near you"
      style={styles.scroll}
      contentContainerStyle={styles.row}
    >
      {nearby.spots.map((spot) => (
        <Chip key={spot.ref ?? spot.name} label={spot.name.toLowerCase()} onPress={() => onPick(spot)} />
      ))}
    </ScrollView>
  );
}

const useStyles = makeStyles(() => ({
  ask: {
    flexDirection: 'row',
  },
  scroll: {
    flexGrow: 0,
  },
  row: {
    gap: space.sm,
  },
}));
