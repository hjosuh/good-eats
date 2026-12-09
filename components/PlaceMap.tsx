import type { PlaceMapProps } from './PlaceMap.types';

/** Web has no native map; callers check `canShowMap` first, so this never draws anything. */
export function PlaceMap(_props: PlaceMapProps) {
  return null;
}
