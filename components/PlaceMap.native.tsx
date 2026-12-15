import { useEffect, useRef, useState } from 'react';
import MapView, { Marker, type LongPressEvent, type MapPressEvent, type Region } from 'react-native-maps';
import { useTheme } from '@/contexts/ThemeContext';
import type { MapFocus, PlaceMapProps } from './PlaceMap.types';

const WORLD: MapFocus = { lat: 20, lng: 0, span: 120 };

function regionOf({ lat, lng, span }: MapFocus): Region {
  return { latitude: lat, longitude: lng, latitudeDelta: span, longitudeDelta: span };
}

/**
 * The phone's own map: Apple Maps on iPhone, Google Maps on Android (react-native-maps picks by platform).
 * Only render it where `canShowMap` is true.
 */
export function PlaceMap({ focus, pin, onTap, onPinDragEnd, onMove, showsUserLocation, preview, style }: PlaceMapProps) {
  const { colors, scheme } = useTheme();
  const map = useRef<MapView>(null);
  const first = useRef(focus ?? null);
  const start = useRef(regionOf(focus ?? WORLD));
  const [ready, setReady] = useState(false);

  // The first focus is already the starting region. Later ones fly there once the native map exists, since
  // moving the camera any earlier is silently dropped.
  useEffect(() => {
    if (ready && focus && focus !== first.current) map.current?.animateToRegion(regionOf(focus), 450);
  }, [focus, ready]);

  const tap = (event: MapPressEvent | LongPressEvent) => {
    const { latitude, longitude } = event.nativeEvent.coordinate;
    onTap?.({ lat: latitude, lng: longitude });
  };

  return (
    <MapView
      ref={map}
      style={style ?? { flex: 1 }}
      initialRegion={start.current}
      onMapReady={() => setReady(true)}
      onPress={onTap ? tap : undefined}
      onLongPress={onTap ? tap : undefined}
      onRegionChangeComplete={
        onMove
          ? (region) =>
              onMove(
                { lat: region.latitude, lng: region.longitude },
                Math.max(region.latitudeDelta, region.longitudeDelta)
              )
          : undefined
      }
      userInterfaceStyle={scheme}
      showsUserLocation={showsUserLocation}
      showsMyLocationButton={false}
      showsCompass={false}
      rotateEnabled={false}
      pitchEnabled={false}
      scrollEnabled={!preview}
      zoomEnabled={!preview}
      liteMode={preview}
      toolbarEnabled={false}
      moveOnMarkerPress={false}
    >
      {pin ? (
        <Marker
          coordinate={{ latitude: pin.lat, longitude: pin.lng }}
          pinColor={colors.accent}
          accessibilityLabel="pinned spot"
          draggable={Boolean(onPinDragEnd)}
          onDragEnd={(event) => {
            const { latitude, longitude } = event.nativeEvent.coordinate;
            onPinDragEnd?.({ lat: latitude, lng: longitude });
          }}
        />
      ) : null}
    </MapView>
  );
}
