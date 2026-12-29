import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Linking, Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlaceMap } from '@/components/PlaceMap';
import type { MapFocus } from '@/components/PlaceMap.types';
import { SpotRow } from '@/components/SpotRow';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { TextField } from '@/components/ui/TextField';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { gutter, space, type } from '@/constants/theme';
import { reversePlace, SEARCH_CREDIT, searchPlaces } from '@/lib/geocode';
import { buzz } from '@/lib/haptics';
import { canShowMap } from '@/lib/mapsSupport';
import { UNNAMED_PIN, type PinnedPlace, type PlaceHit, type Point } from '@/lib/places';
import type { Nearby } from '@/lib/useNearbySpots';
import { userPoint } from '@/lib/userLocation';

type Results = { status: 'idle' | 'loading' | 'ready' | 'error'; places: PlaceHit[] };
// `name` stays null while the spot is being looked up.
type Pin = { point: Point; name: string | null; address: string | null; ref?: string; category?: string };

const IDLE: Results = { status: 'idle', places: [] };
// Degrees across: a few city blocks.
const NEIGHBORHOOD = 0.02;
// Zoomed out this far, the middle of the map says nothing about where someone is eating.
const TOO_WIDE = 20;
// How long to hold the map back hoping to open it right where the person is.
const FIND_PERSON_MS = 1500;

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
 * Google Maps on Android. Where no in-app map is available it is simply a search list. Spots in `nearby` are listed
 * before anything is searched, and one tap on them picks that spot.
 */
export function PlacePicker({
  visible,
  nearby,
  onClose,
  onSelect,
}: {
  visible: boolean;
  nearby?: Nearby;
  onClose: () => void;
  onSelect: (place: PinnedPlace) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useAndroidKeyboardHeight();
  const [term, setTerm] = useState('');
  const [showResults, setShowResults] = useState(false);
  const [focused, setFocused] = useState(false);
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
  const refreshNearby = useRef(nearby?.refresh);
  refreshNearby.current = nearby?.refresh;
  const closest = nearby?.spots ?? [];

  useEffect(() => {
    if (!visible) {
      lookup.current?.abort();
      setTerm('');
      setShowResults(false);
      setFocused(false);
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
        // Location may only just have been allowed.
        refreshNearby.current?.();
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
            category: place.category,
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
    const place: PinnedPlace = { name: hit.name, address: hit.address, lat: hit.lat, lng: hit.lng, ref: hit.ref, category: hit.category };
    if (!canShowMap) {
      onSelect(place);
      return;
    }
    moved.current = true;
    lookup.current?.abort();
    setNotice(null);
    setPin({ point: { lat: hit.lat, lng: hit.lng }, name: hit.name, address: hit.address, ref: hit.ref, category: hit.category });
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
      refreshNearby.current?.();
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
    onSelect({ name: pin.name, address: pin.address, lat: pin.point.lat, lng: pin.point.lng, ref: pin.ref, category: pin.category });
  }

  function chooseNearby(spot: PinnedPlace) {
    buzz.tick();
    Keyboard.dismiss();
    onSelect({ name: spot.name, address: spot.address, lat: spot.lat, lng: spot.lng, ref: spot.ref, cuisines: spot.cuisines, category: spot.category });
  }

  const typed = term.trim().length > 0;
  // With the keyboard up there's no room for the map, so the nearby spots move up under the search box.
  const suggesting = !typed && closest.length > 0;
  const listing = !canShowMap || (typed ? showResults : focused && suggesting);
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

  const nearbyRows = (
    <>
      <Text style={styles.nearbyLabel}>nearby</Text>
      {closest.map((spot, i) => (
        <SpotRow
          key={spot.ref ?? `${spot.name}|${i}`}
          place={spot}
          from={nearby?.point}
          first={i === 0}
          onPress={() => chooseNearby(spot)}
        />
      ))}
    </>
  );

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
          <Text style={styles.title}>where did you eat?</Text>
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
            tone="raised"
            value={term}
            onChangeText={(text) => {
              moved.current = true;
              setTerm(text);
              setShowResults(true);
            }}
            onFocus={() => {
              setFocused(true);
              setShowResults(true);
            }}
            onBlur={() => setFocused(false)}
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

              {suggesting && !pin ? (
                <ScrollView
                  style={styles.nearby}
                  contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, space.lg) }}
                  showsVerticalScrollIndicator={false}
                >
                  {notice ? <Text style={styles.notice}>{notice}</Text> : null}
                  {nearbyRows}
                </ScrollView>
              ) : (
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
              )}
            </>
          ) : null}

          {listing ? (
            <View style={styles.results}>
              <FlatList
                data={suggesting ? [] : results.places}
                keyExtractor={(place) => `${place.name}|${place.address ?? ''}`}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                automaticallyAdjustKeyboardInsets
                showsVerticalScrollIndicator={false}
                contentContainerStyle={[styles.list, { paddingBottom: Math.max(insets.bottom, 16) + 16 + keyboard }]}
                ListHeaderComponent={
                  suggesting ? (
                    <>{nearbyRows}</>
                  ) : busy && !results.places.length ? (
                    <ActivityIndicator color={colors.textMuted} style={styles.spinner} />
                  ) : undefined
                }
                ListEmptyComponent={
                  empty && !suggesting ? (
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
                  results.places.length && !suggesting ? (
                    <Text style={styles.credit}>{SEARCH_CREDIT}</Text>
                  ) : undefined
                }
                renderItem={({ item, index }) => (
                  <SpotRow
                    place={item}
                    from={located ? me.current : null}
                    first={index === 0}
                    onPress={() => choose(item)}
                  />
                )}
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
  title: {
    ...type.title,
    color: c.text,
  },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: c.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  search: {
    paddingHorizontal: gutter,
    paddingVertical: space.md,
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
  nearby: {
    flexGrow: 0,
    maxHeight: '48%',
    paddingHorizontal: gutter,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  nearbyLabel: {
    ...type.meta,
    color: c.textFaint,
    marginTop: space.md,
  },
  notice: {
    ...type.meta,
    color: c.textMuted,
    marginTop: space.md,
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
  credit: {
    ...type.meta,
    color: c.textFaint,
    textAlign: 'center',
    marginTop: space.lg,
  },
}));
