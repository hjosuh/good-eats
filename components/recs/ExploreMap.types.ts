import type { StyleProp, ViewStyle } from 'react-native';
import type { MapFocus } from '@/components/PlaceMap.types';
import type { SpotDetails } from '@/lib/places';
import type { ScoredPlace } from '@/lib/recs';
import type { Box } from '@/lib/scores';

/**
 * A spot on the explore map. Rated spots come from good eats; the rest come from searching an area and may not
 * be tracked yet (`untracked`), in which case `id` is only a stand-in until someone opens or saves it.
 */
export type MapSpot = ScoredPlace & SpotDetails & { ref?: string; untracked?: boolean };

/** Whether a spot has a score or a save to show as a pill, rather than an emoji for what it is. */
export function hasPill(place: MapSpot) {
  return !place.untracked && ((place.rating_count ?? 0) > 0 || !!place.want);
}

export type ExploreMapProps = {
  places: MapSpot[];
  /** Where the map starts; later changes fly the camera there. */
  focus: MapFocus;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** A tapped pin that stands for several crowded spots, with their ids; the map also zooms in to them. */
  onCluster?: (ids: string[]) => void;
  /** The visible box after each pan or zoom. */
  onMove: (box: Box) => void;
  showsUserLocation?: boolean;
  /** Height of whatever floats over the bottom edge, so the map's attribution stays visible above it (iOS). */
  bottomInset?: number;
  style?: StyleProp<ViewStyle>;
};
