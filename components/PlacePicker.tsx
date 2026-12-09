import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Linking, Modal, Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlaceMap } from '@/components/PlaceMap';
import type { MapFocus } from '@/components/PlaceMap.types';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { TextField } from '@/components/ui/TextField';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { gutter, space, type } from '@/constants/theme';
import { deviceLocale, reversePlace, SEARCH_CREDIT, searchPlaces } from '@/lib/geocode';
import { buzz } from '@/lib/haptics';
import { canShowMap } from '@/lib/mapsSupport';
import {
  distanceMeters,
  formatDistance,
  UNNAMED_PIN,
  usesMiles,
  type PinnedPlace,
  type PlaceHit,
  type Point,
} from '@/lib/places';
import { userPoint } from '@/lib/userLocation';

type Results = { status: 'idle' | 'loading' | 'ready' | 'error'; places: PlaceHit[] };
// `name` stays null while the spot is being looked up.
type Pin = { point: Point; name: string | null; address: string | null; ref?: string };

const IDLE: Results = { status: 'idle', places: [] };
// Degrees across: a few city blocks.
const NEIGHBORHOOD = 0.02;
// Zoomed out this far, the middle of the map says nothing about where someone is eating.
const TOO_WIDE = 20;
// How long to hold the map back hoping to open it right where the person is.
const FIND_PERSON_MS = 1500;
const MILES = usesMiles(deviceLocale());

// Full-screen Android windows draw under the keyboard, so the results list has to clear it itself.
function useAndroidKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', (event) => setHeight(event.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}

/**
 * Full-screen place picker: search for a venue, or tap the map to drop a pin. The map is Apple Maps on iPhone and
 * Google Maps on Android. Where no in-app map is available it is simply a search list.
 */
export function PlacePicker({
  visible,
  onClose,
  onSelect,
}: {
  visible: boolean;
  onClose: () => void;
  onSelect: (place: PinnedPlace) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useAndroidKeyboardHeight();
  const [term, setTerm] = useState('');
  const [showResults, setShowResults] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [results, setResults] = useState<Results>(IDLE);
  const [looking, setLooking] = useState(true);
  const [located, setLocated] = useState(false);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [pin, setPin] = useState<Pin | null>(null);
  const me = useRef<Point | null>(null);
  const view = useRef<{ point: Point; span: number } | null>(null);
  const lookup = useRef<AbortController | null>(null);
  // Once the person has done anything themselves, a late location fix must not move the map out from under them.
  const moved = useRef(false);

  useEffect(() => {
    if (!visible) {
      lookup.current?.abort();
      setTerm('');
      setShowResults(false);
      setNotice(null);
      setFocus(null);
      setPin(null);
      return;
    }
    moved.current = false;
    view.current = null;
    setLooking(true);
    let live = true;
    const giveUp = setTimeout(() => setLooking(false), FIND_PERSON_MS);
    userPoint('open').then((found) => {
      if (!live) return;
      clearTimeout(giveUp);
      if (found.ok) {
        me.current = found.point;
        setLocated(true);
        if (!moved.current) setFocus({ ...found.point, span: NEIGHBORHOOD });
      }
      setLooking(false);
    });
    return () => {
      live = false;
      clearTimeout(giveUp);
    };
  }, [visible]);

  useEffect(() => {
    const query = term.trim();
    if (!visible || !query) {
      setResults(IDLE);
      return;
    }
    const controller = new AbortController();
    setResults((previous) => ({ ...previous, status: 'loading' }));
    // The public geocoder is for light use, so wait for a pause in typing.
    const timer = setTimeout(() => {
      const looked = view.current;
      const near = looked && looked.span < TOO_WIDE ? looked.point : me.current;
      searchPlaces(query, near, controller.signal, (places) => setResults({ status: 'loading', places })).then(
        (places) => setResults({ status: 'ready', places }),
        () => {
          if (!controller.signal.aborted) setResults({ status: 'error', places: [] });
        }
      );
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term, visible, attempt]);

  const drop = useCallback((point: Point) => {
    moved.current = true;
    lookup.current?.abort();
    const controller = new AbortController();
    lookup.current = controller;
    setNotice(null);
    setPin({ point, name: null, address: null });
    setShowResults(false);
    Keyboard.dismiss();
    reversePlace(point, controller.signal).then(
      (place) => {
        if (!controller.signal.aborted) {
          setPin({
            point: { lat: place.lat, lng: place.lng },
            name: place.name,
            address: place.address,
            ref: place.ref,
          });
        }
      },
      () => {
        if (!controller.signal.aborted) setPin({ point, name: UNNAMED_PIN, address: null });
      }
    );
  }, []);

  function choose(hit: PlaceHit) {
    buzz.tick();
    const place: PinnedPlace = { name: hit.name, address: hit.address, lat: hit.lat, lng: hit.lng, ref: hit.ref };
    if (!canShowMap) {
      onSelect(place);
      return;
    }
    moved.current = true;
    lookup.current?.abort();
    setNotice(null);
    setPin({ point: { lat: hit.lat, lng: hit.lng }, name: hit.name, address: hit.address, ref: hit.ref });
    setFocus({ lat: hit.lat, lng: hit.lng, span: hit.span });
    setShowResults(false);
    Keyboard.dismiss();
  }

  async function locate() {
    buzz.tick();
    setLocating(true);
    const found = await userPoint('locate');
    setLocating(false);
    if (found.ok) {
      me.current = found.point;
      setLocated(true);
      setFocus({ ...found.point, span: NEIGHBORHOOD });
      drop(found.point);
      return;
    }
    buzz.error();
    if (found.reason === 'blocked') {
      setNotice('location is off for good eats. you can turn it on in settings.');
      Linking.openSettings().catch(() => {});
    } else if (found.reason === 'denied') {
      setNotice('location is off. search above, or tap the map.');
    } else {
      setNotice('couldn’t find your location. try again, or tap the map.');
    }
  }

  function confirm() {
    if (!pin || pin.name === null) return;
    buzz.tick();
    onSelect({ name: pin.name, address: pin.address, lat: pin.point.lat, lng: pin.point.lng, ref: pin.ref });
  }

  const listing = !canShowMap || (showResults && term.trim().length > 0);
  const busy = results.status === 'loading' || (results.status === 'idle' && term.trim().length > 0);
  let empty: { icon: boolean; text: string; retry?: boolean } | null = null;
  if (results.status === 'idle' && !term.trim()) empty = { icon: true, text: 'search for the place you ate.' };
  else if (results.status === 'ready' && !results.places.length) {
    empty = {
      icon: false,
      text: canShowMap
        ? 'no places found. try another search, or tap the map to drop a pin.'
        : 'no places found. try another search.',
    };
  } else if (results.status === 'error') {
    empty = { icon: false, text: 'place search is unavailable right now.', retry: true };
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      allowSwipeDismissal
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={[styles.root, { paddingTop: Platform.OS === 'ios' ? space.lg : insets.top + space.md }]}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.title}>add a location</Text>
            <Text style={styles.sub}>where did you eat?</Text>
          </View>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="close"
            pressedScale={0.9}
            onPress={onClose}
            style={styles.close}
          >
            <Icon ios="xmark" md="close" color={colors.text} size={15} />
          </PressableScale>
        </View>

        <View style={styles.search}>
          <TextField
            value={term}
            onChangeText={(text) => {
              moved.current = true;
              setTerm(text);
              setShowResults(true);
            }}
            onFocus={() => setShowResults(true)}
            autoFocus={!canShowMap}
            maxLength={80}
            placeholder="search places"
            accessibilityLabel="search places"
            autoCorrect={false}
            returnKeyType="search"
            clearButtonMode="while-editing"
            leading={<Icon ios="magnifyingglass" md="search" size={15} color={colors.textFaint} />}
          />
        </View>

        <View style={styles.body}>
          {canShowMap ? (
            <>
              <View style={styles.mapArea}>
                {looking ? null : (
                  <PlaceMap
                    focus={focus}
                    pin={pin?.point}
                    onTap={drop}
                    onPinDragEnd={drop}
                    onMove={(point, span) => {
                      view.current = { point, span };
                    }}
                    showsUserLocation={located}
                    style={StyleSheet.absoluteFill}
                  />
                )}
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel="use my location"
                  pressedScale={0.92}
                  disabled={locating}
                  onPress={locate}
                  style={styles.locate}
                >
                  {locating ? (
                    <ActivityIndicator color={colors.textMuted} />
                  ) : (
                    <Icon ios="location" md="my_location" size={17} color={colors.accent} />
                  )}
                </PressableScale>
              </View>

              <View style={[styles.card, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>
                <View style={styles.cardText}>
                  {pin && pin.name !== null ? (
                    <>
                      <Text style={styles.placeName} numberOfLines={1}>
                        {pin.name}
                      </Text>
                      {pin.address ? (
                        <Text style={styles.placeAddress} numberOfLines={1}>
                          {pin.address}
                        </Text>
                      ) : null}
                    </>
                  ) : pin ? (
                    <View style={styles.finding}>
                      <ActivityIndicator color={colors.textMuted} size="small" />
                      <Text style={styles.hint}>finding the place…</Text>
                    </View>
                  ) : (
                    <Text style={styles.hint}>{notice ?? 'search above, or tap the map to drop a pin.'}</Text>
                  )}
                </View>
                <Button label="use this location" disabled={!pin || pin.name === null} onPress={confirm} />
              </View>
            </>
          ) : null}

          {listing ? (
            <View style={styles.results}>
              <FlatList
                data={results.places}
                keyExtractor={(place) => `${place.name}|${place.address ?? ''}`}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                automaticallyAdjustKeyboardInsets
                showsVerticalScrollIndicator={false}
                contentContainerStyle={[styles.list, { paddingBottom: Math.max(insets.bottom, 16) + 16 + keyboard }]}
                ListHeaderComponent={
                  busy && !results.places.length ? (
                    <ActivityIndicator color={colors.textMuted} style={styles.spinner} />
                  ) : undefined
                }
                ListEmptyComponent={
                  empty ? (
                    <View style={styles.empty}>
                      {empty.icon ? (
                        <Icon ios="mappin.and.ellipse" md="place" size={22} color={colors.textFaint} />
                      ) : null}
                      <Text style={styles.emptyText}>{empty.text}</Text>
                      {empty.retry ? (
                        <Button variant="plain" size="sm" label="try again" onPress={() => setAttempt((n) => n + 1)} />
                      ) : null}
                    </View>
                  ) : undefined
                }
                ListFooterComponent={
                  results.places.length ? <Text style={styles.credit}>{SEARCH_CREDIT}</Text> : undefined
                }
                renderItem={({ item, index }) => {
                  const away = located && me.current ? distanceMeters(me.current, item) : null;
                  const detail = [away === null ? '' : formatDistance(away, MILES), item.address ?? '']
                    .filter(Boolean)
                    .join(' · ');
                  const spoken = [
                    item.name,
                    away === null ? '' : `${formatDistance(away, MILES, true)} away`,
                    item.address ?? '',
                  ]
                    .filter(Boolean)
                    .join(', ');
                  return (
                    <PressableScale
                      accessibilityRole="button"
                      accessibilityLabel={spoken}
                      pressedScale={0.985}
                      onPress={() => choose(item)}
                      style={[styles.row, index > 0 && styles.divider]}
                    >
                      <View style={styles.badge}>
                        <Icon ios="mappin" md="place" size={15} color={colors.textMuted} />
                      </View>
                      <View style={styles.rowText}>
                        <Text style={styles.rowName} numberOfLines={1}>
                          {item.name}
                        </Text>
                        {detail ? (
                          <Text style={styles.rowAddress} numberOfLines={1}>
                            {detail}
                          </Text>
                        ) : null}
                      </View>
                    </PressableScale>
                  );
                }}
              />
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  root: {
    flex: 1,
    backgroundColor: c.surface,
  },
  header: {
    paddingHorizontal: gutter,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerText: {
    flex: 1,
  },
  title: {
    ...type.title,
    color: c.text,
  },
  sub: {
    ...type.meta,
    color: c.textMuted,
    marginTop: 2,
  },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  search: {
    paddingHorizontal: gutter,
    paddingTop: space.lg,
    paddingBottom: space.md,
  },
  body: {
    flex: 1,
  },
  mapArea: {
    flex: 1,
    backgroundColor: c.fill,
  },
  locate: {
    position: 'absolute',
    top: space.md,
    right: gutter,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: c.scheme === 'dark' ? 0.25 : 0.1,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  card: {
    paddingHorizontal: gutter,
    paddingTop: space.lg,
    gap: space.md,
    backgroundColor: c.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  cardText: {
    minHeight: 44,
    justifyContent: 'center',
    gap: 2,
  },
  placeName: {
    ...type.name,
    color: c.text,
  },
  placeAddress: {
    ...type.meta,
    color: c.textMuted,
  },
  hint: {
    ...type.body,
    color: c.textMuted,
  },
  finding: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  results: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: c.surface,
  },
  list: {
    flexGrow: 1,
    paddingHorizontal: gutter,
  },
  spinner: {
    marginTop: space.xl,
  },
  empty: {
    alignItems: 'center',
    gap: space.sm,
    paddingTop: space.xxl,
    paddingHorizontal: space.lg,
  },
  emptyText: {
    ...type.body,
    color: c.textMuted,
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    height: 60,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  badge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: c.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {
    flex: 1,
  },
  rowName: {
    ...type.name,
    fontSize: 16,
    color: c.text,
  },
  rowAddress: {
    ...type.meta,
    color: c.textMuted,
    marginTop: 1,
  },
  credit: {
    ...type.meta,
    color: c.textFaint,
    textAlign: 'center',
    marginTop: space.lg,
  },
}));
