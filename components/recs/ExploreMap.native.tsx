import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import MapView, { Marker, type Region } from 'react-native-maps';
import type { MapFocus } from '@/components/PlaceMap.types';
import { leadScore } from '@/components/recs/kit';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts } from '@/constants/theme';
import { PIN, hitTest, layoutPins, project, zoomOnto, type MapPin, type PinSpot, type Rect } from '@/lib/mapLabels';
import { boxAround, formatScore } from '@/lib/scores';
import { spotKind } from '@/lib/spotKind';
import { hasPill, type ExploreMapProps, type MapSpot } from './ExploreMap.types';

function regionOf({ lat, lng, span }: MapFocus): Region {
  return { latitude: lat, longitude: lng, latitudeDelta: span, longitudeDelta: span };
}

/** How long a pin that answered a tap ignores the same tap arriving again another way (map, select, press). */
const ECHO_MS = 700;

function boxOf(rect: Rect) {
  return {
    position: 'absolute' as const,
    left: rect.left,
    top: rect.top,
    width: rect.right - rect.left,
    height: rect.bottom - rect.top,
  };
}

/**
 * Every spot in view as a pin with its name, like the labels on a maps app: rated spots as a score pill (green at
 * 4.0 and up), the rest as an emoji for what they are (🍕, ☕). Where it's too crowded for every name, a pin also
 * stands for the spots around it ("+2") and zooms in to them when tapped. Apple Maps on iPhone, Google Maps on
 * Android; only rendered where `canShowMap` is true.
 */
export function ExploreMap({
  places,
  focus,
  selected,
  onSelect,
  onCluster,
  onMove,
  showsUserLocation,
  bottomInset = 0,
  style,
}: ExploreMapProps) {
  const { scheme } = useTheme();
  const map = useRef<MapView>(null);
  const first = useRef(focus);
  const start = useRef(regionOf(focus));
  const [ready, setReady] = useState(false);
  const [region, setRegion] = useState<Region>(start.current);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const sized = useRef(size);
  sized.current = size;

  useEffect(() => {
    if (ready && focus !== first.current) map.current?.animateToRegion(regionOf(focus), 450);
  }, [focus, ready]);

  // Pins are laid out against what the map really shows, corner to corner. Its own region (and its boundaries) leave
  // out the strips under the bars and the card, so labels would be placed for a different map than the one on screen.
  const measure = useCallback((fallback: Region | null) => {
    const { width, height } = sized.current;
    const shown = map.current;
    const keep = () => {
      if (fallback) setRegion(fallback);
    };
    if (!shown || !(width > 0 && height > 0)) return keep();
    Promise.all([shown.coordinateForPoint({ x: 0, y: 0 }), shown.coordinateForPoint({ x: width, y: height })])
      .then(([northWest, southEast]) => {
        let lngSpan = southEast.longitude - northWest.longitude;
        if (lngSpan < 0) lngSpan += 360;
        const latSpan = northWest.latitude - southEast.latitude;
        if (!(latSpan > 0 && lngSpan > 0)) return keep();
        setRegion({
          latitude: (northWest.latitude + southEast.latitude) / 2,
          longitude: northWest.longitude + lngSpan / 2,
          latitudeDelta: latSpan,
          longitudeDelta: lngSpan,
        });
      })
      .catch(keep);
  }, []);

  useEffect(() => {
    if (ready) measure(null);
  }, [ready, size, measure]);

  const spots = useMemo(
    () =>
      places.map((place): PinSpot => {
        const pill = hasPill(place);
        const { score } = leadScore(place);
        return {
          id: place.id,
          lat: place.lat,
          lng: place.lng,
          name: place.name,
          kind: pill ? 'pill' : 'badge',
          rank: pill ? 1 + (score ?? 0) : 0,
          z: pill ? (score !== null && score >= 4 ? 4 : 3) : 1,
        };
      }),
    [places]
  );
  const view = useMemo(() => ({ ...region, ...size }), [region, size]);
  const pins = useMemo(() => layoutPins(spots, view, selected), [spots, view, selected]);
  const byId = useMemo(() => new Map(places.map((place) => [place.id, place])), [places]);

  // Taps arrive after renders; they act on whatever is on the map right then.
  const live = useRef({ pins, view, byId, onSelect, onCluster });
  live.current = { pins, view, byId, onSelect, onCluster };
  const answered = useRef({ id: '', at: 0 });

  const press = useCallback((id: string) => {
    const now = Date.now();
    if (answered.current.id === id && now - answered.current.at < ECHO_MS) return;
    answered.current = { id, at: now };
    const { pins, view, byId, onSelect, onCluster } = live.current;
    const pin = pins.find((p) => p.id === id);
    if (!pin) {
      if (!id.startsWith('group:')) onSelect(id);
      return;
    }
    if (pin.ids.length < 2) {
      onSelect(pin.spot);
      return;
    }
    if (onCluster) onCluster(pin.ids);
    else onSelect(pin.spot);
    const points = pin.ids.flatMap((spotId) => byId.get(spotId) ?? []);
    const next = zoomOnto(points, view);
    if (next) map.current?.animateToRegion(next, 400);
  }, []);

  return (
    <MapView
      ref={map}
      style={style ?? { flex: 1 }}
      initialRegion={start.current}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setSize((was) => (was.width === width && was.height === height ? was : { width, height }));
      }}
      onMapReady={() => {
        setReady(true);
        onMove(boxAround(focus, focus.span));
      }}
      onRegionChangeComplete={(next) => {
        measure(next);
        onMove(boxAround({ lat: next.latitude, lng: next.longitude }, next.latitudeDelta, next.longitudeDelta));
      }}
      onPress={(event) => {
        // On iPhone a tap on a pin often reaches only the map, so find the pin under it here.
        const { coordinate, position } = event.nativeEvent;
        const { pins, view } = live.current;
        const at = coordinate ? project(view, coordinate.latitude, coordinate.longitude) : position;
        const hit = at ? hitTest(pins, at.x, at.y) : null;
        if (hit) {
          press(hit.id);
          return;
        }
        // A pin that already answered this tap itself keeps it; anywhere else clears the selection.
        if (Date.now() - answered.current.at < 400) return;
        answered.current = { id: '', at: 0 };
        onSelect(null);
      }}
      userInterfaceStyle={scheme}
      // MapKit lays its logo and legal link out inside these margins without moving the camera.
      mapPadding={Platform.OS === 'ios' ? { top: 0, left: 0, right: 0, bottom: bottomInset } : undefined}
      showsUserLocation={showsUserLocation}
      showsMyLocationButton={false}
      showsCompass={false}
      showsPointsOfInterests={false}
      rotateEnabled={false}
      pitchEnabled={false}
      toolbarEnabled={false}
      moveOnMarkerPress={false}
    >
      {pins.map((pin) => {
        const place = byId.get(pin.spot);
        return place ? (
          <SpotPin key={pin.key} pin={pin} place={place} active={pin.spot === selected} onPress={press} />
        ) : null;
      })}
    </MapView>
  );
}

type PinProps = {
  pin: MapPin;
  place: MapSpot;
  active: boolean;
  onPress: (id: string) => void;
};

/** Android snapshots custom marker views; let it redraw briefly after a change, then freeze for smooth panning. */
function useTracking(active: boolean, look: unknown = null) {
  const { colors } = useTheme();
  const [track, setTrack] = useState(true);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    setTrack(true);
    const t = setTimeout(() => setTrack(false), 500);
    return () => clearTimeout(t);
  }, [active, look, colors]);
  return Platform.OS === 'android' ? track : active;
}

const LABEL_ALIGN = { below: 'center', above: 'center', right: 'flex-start', left: 'flex-end' } as const;

/** A spot as a pin: its score pill or emoji badge, and its name beside it, with how many more spots it stands for. */
const SpotPin = memo(
  function SpotPin({ pin, place, active, onPress }: PinProps) {
    const styles = useStyles();
    const { score } = leadScore(place);
    const more = pin.ids.length - 1;
    const tracks = useTracking(active, `${score}:${more}:${place.want}`);
    const kind = spotKind(place);
    const great = score !== null && score >= 4;
    const what = pin.kind === 'pill' ? formatScore(score) : `${kind.label}, not rated yet`;

    return (
      <Marker
        identifier={pin.id}
        coordinate={{ latitude: place.lat, longitude: place.lng }}
        onPress={() => onPress(pin.id)}
        onSelect={() => onPress(pin.id)}
        tracksViewChanges={tracks}
        anchor={pin.anchor}
        centerOffset={pin.centerOffset}
        zIndex={active ? 10 : pin.z}
        accessibilityLabel={more ? `${place.name} and ${more} more spots here` : `${place.name}, ${what}`}
      >
        {/* Kept as a real view: Apple Maps sizes and centres the pin on its first child, so it must be the whole box. */}
        <View collapsable={false} style={{ width: pin.width, height: pin.height }}>
          <View style={[boxOf(pin.body), styles.body]}>
            {pin.kind === 'pill' ? (
              <View style={styles.wrap}>
                <View style={[styles.pill, great && styles.great, active && styles.active]}>
                  <Text style={[styles.text, great && styles.textGreat, active && styles.textActive]}>
                    {score === null ? (place.want ? '♡' : '–') : formatScore(score)}
                  </Text>
                </View>
                <View style={[styles.tail, great && styles.tailGreat, active && styles.tailActive]} />
              </View>
            ) : (
              <View style={[styles.badge, active && styles.badgeActive]}>
                <Text style={styles.emoji} allowFontScaling={false}>
                  {kind.emoji}
                </Text>
              </View>
            )}
          </View>
          <View style={[boxOf(pin.label), styles.labelRow, { justifyContent: LABEL_ALIGN[pin.side] }]}>
            <Text style={[styles.label, active && styles.labelActive]} numberOfLines={1} allowFontScaling={false}>
              {pin.name}
            </Text>
            {more ? (
              <Text style={styles.more} allowFontScaling={false}>
                {` +${more}`}
              </Text>
            ) : null}
          </View>
        </View>
      </Marker>
    );
  },
  (a, b) =>
    a.pin.key === b.pin.key &&
    a.pin.ids.length === b.pin.ids.length &&
    a.pin.z === b.pin.z &&
    a.active === b.active &&
    a.place === b.place &&
    a.onPress === b.onPress
);

const useStyles = makeStyles((c) => ({
  body: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  label: {
    flexShrink: 1,
    height: PIN.labelHeight,
    fontFamily: fonts.semibold,
    fontSize: 11,
    lineHeight: PIN.labelHeight,
    color: c.text,
    textShadowColor: c.bg,
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 0 },
  },
  labelActive: {
    fontFamily: fonts.bold,
  },
  more: {
    height: PIN.labelHeight,
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: PIN.labelHeight,
    color: c.accent,
    textShadowColor: c.bg,
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 0 },
  },
  badge: {
    width: PIN.badge,
    height: PIN.badge,
    borderRadius: PIN.badge / 2,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  badgeActive: {
    borderWidth: 2,
    borderColor: c.text,
    transform: [{ scale: 1.15 }],
  },
  emoji: {
    fontSize: 12,
    lineHeight: 15,
    textAlign: 'center',
  },
  wrap: {
    height: PIN.pillHeight,
    alignItems: 'center',
    paddingHorizontal: 2,
    paddingTop: 2,
  },
  pill: {
    minWidth: 36,
    height: 24,
    paddingHorizontal: 7,
    borderRadius: 12,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  great: {
    backgroundColor: c.accent,
    borderColor: c.accent,
  },
  active: {
    backgroundColor: c.text,
    borderColor: c.text,
    transform: [{ scale: 1.12 }],
  },
  text: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: c.text,
    fontVariant: ['tabular-nums'],
  },
  textGreat: {
    color: c.onAccent,
  },
  textActive: {
    color: c.bg,
  },
  tail: {
    width: 8,
    height: 8,
    marginTop: -5,
    transform: [{ rotate: '45deg' }],
    backgroundColor: c.surface,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: c.hairline,
  },
  tailGreat: {
    backgroundColor: c.accent,
    borderColor: c.accent,
  },
  tailActive: {
    backgroundColor: c.text,
    borderColor: c.text,
  },
}));
