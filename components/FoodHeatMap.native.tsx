import { useEffect, useRef } from 'react';
import { MapWebView, type MapWebViewHandle, type WebRegion } from '@/components/MapWebView';
import { useTheme } from '@/contexts/ThemeContext';
import { heatPoints } from '@/lib/foodMap';
import type { FoodHeatMapProps } from './FoodHeatMap.types';

const CLOSE_SPAN = 0.012;

function regionOf(lat: number, lng: number, span: number): WebRegion {
  return { latitude: lat, longitude: lng, latitudeDelta: span, longitudeDelta: span };
}

/**
 * A heat map of where someone eats, on both phones: MapLibre's heat layer over OpenStreetMap tiles in a web view.
 * Apple Maps has no heat layer, so iPhone uses the same map here as Android does everywhere.
 */
export function FoodHeatMap({ spots, focus, selected, onSelect, style }: FoodHeatMapProps) {
  const { colors, scheme } = useTheme();
  const map = useRef<MapWebViewHandle>(null);
  const start = useRef(regionOf(focus.lat, focus.lng, focus.span));
  const shownFocus = useRef(focus);
  const latest = useRef(spots);
  latest.current = spots;

  const first = useRef(true);
  useEffect(() => {
    // The first set is drawn by onReady; later ones replace it.
    if (first.current) {
      first.current = false;
      return;
    }
    map.current?.setHeat(heatPoints(spots));
  }, [spots]);

  useEffect(() => {
    if (focus === shownFocus.current) return;
    shownFocus.current = focus;
    map.current?.flyTo(regionOf(focus.lat, focus.lng, focus.span));
  }, [focus]);

  useEffect(() => {
    const spot = selected ? spots.find((s) => s.key === selected) : null;
    if (spot) map.current?.flyTo(regionOf(spot.lat, spot.lng, CLOSE_SPAN));
  }, [selected, spots]);

  return (
    <MapWebView
      ref={map}
      initial={start.current}
      scheme={scheme}
      pinColor={colors.accent}
      // The page reloads when the theme flips, so the heat is drawn again each time it's ready.
      onReady={() => map.current?.setHeat(heatPoints(latest.current))}
      onMarker={onSelect}
      style={style}
    />
  );
}
