import { useEffect, useRef } from 'react';
import { useTheme } from '@/contexts/ThemeContext';
import { MapWebView, type MapWebViewHandle, type WebRegion } from './MapWebView';
import type { MapFocus, PlaceMapProps } from './PlaceMap.types';

const WORLD: MapFocus = { lat: 20, lng: 0, span: 120 };

function regionOf({ lat, lng, span }: MapFocus): WebRegion {
  return { latitude: lat, longitude: lng, latitudeDelta: span, longitudeDelta: span };
}

/** Android's place map: an OpenStreetMap map in a web view, so it works without a Google Maps key. */
export function PlaceMap({ focus, pin, onTap, onPinDragEnd, onMove, showsUserLocation, preview, style }: PlaceMapProps) {
  const { colors, scheme } = useTheme();
  const map = useRef<MapWebViewHandle>(null);
  const first = useRef(focus ?? null);
  const start = useRef(regionOf(focus ?? WORLD));

  useEffect(() => {
    if (focus && focus !== first.current) map.current?.flyTo(regionOf(focus));
  }, [focus]);

  const draggable = Boolean(onPinDragEnd);
  useEffect(() => {
    map.current?.setPin(pin ?? null, draggable);
  }, [pin?.lat, pin?.lng, draggable]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <MapWebView
      ref={map}
      initial={start.current}
      scheme={scheme}
      still={preview}
      pinColor={colors.accent}
      food="named"
      showsUserLocation={showsUserLocation}
      onTap={onTap}
      onPinDragEnd={onPinDragEnd}
      onMove={
        onMove
          ? (r) => onMove({ lat: r.latitude, lng: r.longitude }, Math.max(r.latitudeDelta, r.longitudeDelta))
          : undefined
      }
      style={style}
    />
  );
}
