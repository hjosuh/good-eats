import type { StyleProp, ViewStyle } from 'react-native';
import type { FoodSpot } from '@/lib/foodMap';

export type FoodHeatMapProps = {
  spots: FoodSpot[];
  /** Where the map frames; a new value flies the camera there. */
  focus: { lat: number; lng: number; span: number };
  /** The spot to zoom in on, by key. */
  selected: string | null;
  onSelect: (key: string) => void;
  style?: StyleProp<ViewStyle>;
};
