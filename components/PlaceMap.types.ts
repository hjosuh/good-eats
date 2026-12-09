import type { StyleProp, ViewStyle } from 'react-native';
import type { Point } from '@/lib/places';

/** Where the camera should look, and how many degrees across it should show. */
export type MapFocus = Point & { span: number };

export type PlaceMapProps = {
  /** The camera moves whenever this object changes. */
  focus?: MapFocus | null;
  pin?: Point | null;
  /** A tap or long-press on the map. */
  onTap?: (point: Point) => void;
  /** Makes the pin draggable; called with where it was dropped. */
  onPinDragEnd?: (point: Point) => void;
  /** Called after each pan or zoom with where the camera now looks. */
  onMove?: (center: Point, span: number) => void;
  showsUserLocation?: boolean;
  /** A still picture of the spot: no panning or zooming, and a light render on Android. */
  preview?: boolean;
  style?: StyleProp<ViewStyle>;
};
