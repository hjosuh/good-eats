import { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { Chip, ErrorLine, ScoreBadge } from '@/components/recs/kit';
import { CuisineSheet } from '@/components/recs/CuisineSheet';
import { RatingSlider } from '@/components/recs/RatingSlider';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, imageFade, radii, space, type } from '@/constants/theme';
import { confirmDestructive } from '@/lib/confirm';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import { shortDate } from '@/lib/meals';
import { signPaths } from '@/lib/photos';
import {
  copyPlatePhoto,
  deleteReview,
  discardReviewPhotos,
  placeDetail,
  reviewPhotoUrl,
  saveReview,
  uploadReviewPhoto,
  type PlaceDetail,
} from '@/lib/recs';
import {
  DISH_MAX,
  REVIEW_MAX_DISHES,
  REVIEW_MAX_PHOTOS,
  REVIEW_MIN_PHOTOS,
  SCORE_START,
  UUID,
  addDish,
  clampScore,
  isCuisine,
  priceLabel,
  toScore,
} from '@/lib/scores';
import { isVibe, MAX_VIBES, toggleVibe, VIBES } from '@/lib/vibes';

const BODY_MAX = 1000;
const TILE = 96;

export default function ReviewScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ placeId: string; score?: string }>();
  const placeId = typeof params.placeId === 'string' && UUID.test(params.placeId) ? params.placeId : null;
  const [detail, setDetail] = useState<PlaceDetail | null | undefined>(undefined);
  const [plateUrls, setPlateUrls] = useState<Map<string, string>>(new Map());
  const [score, setScore] = useState(SCORE_START);
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(0);
  const [dishes, setDishes] = useState<string[]>([]);
  const [dish, setDish] = useState('');
  const [price, setPrice] = useState<number | null>(null);
  const [cuisine, setCuisine] = useState<string | null>(null);
  const [cuisineOpen, setCuisineOpen] = useState(false);
  const [vibes, setVibes] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Photos uploaded on this screen, so leaving without saving can clean them up.
  const fresh = useRef(new Set<string>());
  const original = useRef<string[]>([]);
  const saved = useRef(false);

  useEffect(() => {
    if (!placeId) {
      setDetail(null);
      return;
    }
    let live = true;
    placeDetail(placeId)
      .then((d) => {
        if (!live) return;
        setDetail(d);
        if (!d) return;
        const mine = d.reviews.find((r) => r.mine);
        const fromParam = toScore(params.score);
        setScore(clampScore(fromParam ?? mine?.score ?? toScore(d.stats?.my_score) ?? SCORE_START));
        if (mine) {
          setBody(mine.body);
          setPhotos(mine.photos);
          original.current = mine.photos;
          setDishes(mine.dishes);
          setVibes((mine.vibes ?? []).filter(isVibe));
        }
        setPrice(mine?.price ?? d.place.price ?? null);
        setCuisine(mine?.cuisine ?? d.place.cuisine ?? null);
        if (d.my_visits.length) {
          signPaths(d.my_visits.map((v) => v.food_path))
            .then((urls) => live && setPlateUrls(urls))
            .catch(() => {});
        }
      })
      .catch((err) => {
        if (!live) return;
        setDetail(null);
        setError(errorText(err, 'could not load this spot.'));
      });
    return () => {
      live = false;
    };
    // The score param only seeds the first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeId]);

  // Leaving without saving drops whatever was uploaded here.
  useEffect(
    () => () => {
      if (!saved.current) discardReviewPhotos([...fresh.current]).catch(() => {});
    },
    []
  );

  const mine = detail?.reviews.find((r) => r.mine) ?? null;
  const room = REVIEW_MAX_PHOTOS - photos.length - uploading;
  const missing = Math.max(0, REVIEW_MIN_PHOTOS - photos.length);
  const ready = !!body.trim() && missing === 0 && uploading === 0;

  async function addShots(shots: { uri: string; width?: number }[]) {
    if (!user || !shots.length) return;
    const take = shots.slice(0, Math.max(0, room));
    setUploading((n) => n + take.length);
    setError(null);
    await Promise.all(
      take.map(async (shot) => {
        try {
          const path = await uploadReviewPhoto(user.id, shot);
          fresh.current.add(path);
          setPhotos((prev) => [...prev, path]);
        } catch (err) {
          buzz.error();
          setError(errorText(err, 'a photo did not upload.'));
        } finally {
          setUploading((n) => n - 1);
        }
      })
    );
  }

  async function pickLibrary() {
    if (room <= 0) return;
    buzz.tick();
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.9,
        allowsMultipleSelection: true,
        selectionLimit: room,
      });
      if (!result.canceled) await addShots(result.assets.map((a) => ({ uri: a.uri, width: a.width })));
    } catch (err) {
      setError(errorText(err, 'could not choose photos.'));
    }
  }

  async function takePhoto() {
    if (room <= 0) return;
    buzz.tick();
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setError('camera access is off. turn it on in settings.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.85 });
      const asset = result.assets?.[0];
      if (!result.canceled && asset) await addShots([{ uri: asset.uri, width: asset.width }]);
    } catch (err) {
      setError(errorText(err, 'could not open the camera.'));
    }
  }

  async function addPlate(foodPath: string) {
    if (!user || room <= 0) return;
    buzz.tick();
    setUploading((n) => n + 1);
    setError(null);
    try {
      const path = await copyPlatePhoto(user.id, foodPath);
      fresh.current.add(path);
      setPhotos((prev) => [...prev, path]);
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not add that plate.'));
    } finally {
      setUploading((n) => n - 1);
    }
  }

  function removePhoto(path: string) {
    buzz.tick();
    setPhotos((prev) => prev.filter((p) => p !== path));
    if (fresh.current.has(path)) {
      fresh.current.delete(path);
      discardReviewPhotos([path]).catch(() => {});
    }
  }

  function commitDish() {
    const next = addDish(dishes, dish);
    if (next !== dishes) buzz.tick();
    setDishes(next);
    setDish('');
  }

  async function submit() {
    if (!placeId || !ready || saving) return;
    setSaving(true);
    setError(null);
    const pending = dish.trim() ? addDish(dishes, dish) : dishes;
    try {
      await saveReview({
        placeId,
        score,
        body: body.trim(),
        photos,
        dishes: pending,
        price,
        cuisine: cuisine && isCuisine(cuisine) ? cuisine : null,
        vibes,
      });
      saved.current = true;
      const dropped = original.current.filter((p) => !photos.includes(p));
      discardReviewPhotos(dropped).catch(() => {});
      buzz.success();
      leave();
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not post your review.'));
    } finally {
      setSaving(false);
    }
  }

  function remove() {
    if (!mine) return;
    const go = async () => {
      setSaving(true);
      try {
        await deleteReview(mine.id);
        saved.current = true;
        discardReviewPhotos([...original.current, ...fresh.current]).catch(() => {});
        buzz.success();
        leave();
      } catch (err) {
        buzz.error();
        setError(errorText(err, 'could not delete your review.'));
        setSaving(false);
      }
    };
    confirmDestructive('delete your review?', 'your score stays, the words and photos go.', 'delete', go);
  }

  function leave() {
    if (router.canGoBack()) router.back();
    else if (placeId) router.replace({ pathname: '/place/[id]', params: { id: placeId } });
    else router.replace('/(tabs)/recs');
  }

  const header = (
    <View style={styles.bar}>
      <PressableScale accessibilityRole="button" hitSlop={10} onPress={leave} style={styles.barSide}>
        <Text style={styles.cancel}>cancel</Text>
      </PressableScale>
      <Text style={styles.barTitle}>{mine ? 'edit review' : 'review'}</Text>
      <View style={[styles.barSide, styles.barRight]}>
        <Button label="post" size="sm" disabled={!ready} loading={saving} onPress={submit} />
      </View>
    </View>
  );

  if (detail === undefined) {
    return (
      <Screen contentStyle={styles.content}>
        {header}
        <Skeleton style={styles.skeleton}>
          <Bone w={200} h={24} />
          <Bone w="100%" h={120} r={radii.lg} />
          <Bone w="100%" h={TILE} r={radii.md} />
          <Bone w="100%" h={110} r={radii.md} />
        </Skeleton>
      </Screen>
    );
  }

  if (!detail) {
    return (
      <Screen contentStyle={styles.content}>
        {header}
        <Text style={styles.muted}>{error ?? 'this spot could not be found.'}</Text>
      </Screen>
    );
  }

  return (
    <Screen scroll contentStyle={styles.content}>
      {header}
      <View style={styles.titleRow}>
        <View style={styles.flex}>
          <Text style={styles.place} numberOfLines={2}>
            {detail.place.name.toLowerCase()}
          </Text>
          <Text style={styles.muted}>reviews are public and show your score</Text>
        </View>
        <ScoreBadge score={score} size="md" />
      </View>

      <View style={styles.block}>
        <Text style={styles.label}>your score</Text>
        <RatingSlider value={score} onChange={setScore} />
      </View>

      <View style={styles.block}>
        <View style={styles.labelRow}>
          <Text style={styles.label}>photos</Text>
          <Text style={[styles.hint, missing > 0 && styles.hintNeeded]}>
            {missing > 0 ? `add ${missing} more` : `${photos.length} of ${REVIEW_MAX_PHOTOS}`}
          </Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tiles}>
          {photos.map((path, i) => (
            <View key={path} style={styles.tile}>
              <Image
                source={{ uri: reviewPhotoUrl(path) }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                transition={imageFade(160)}
              />
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={`remove photo ${i + 1}`}
                hitSlop={6}
                pressedScale={0.9}
                onPress={() => removePhoto(path)}
                style={styles.tileRemove}
              >
                <Icon ios="xmark" md="close" size={11} color="#FFFFFF" />
              </PressableScale>
            </View>
          ))}
          {Array.from({ length: uploading }, (_, i) => (
            <Skeleton key={`up-${i}`}>
              <Bone w={TILE} h={TILE} r={radii.md} />
            </Skeleton>
          ))}
          {room > 0 ? (
            <>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel="add photos from your library"
                pressedScale={0.96}
                onPress={pickLibrary}
                style={[styles.tile, styles.addTile]}
              >
                <Icon ios="photo.on.rectangle" md="photo_library" size={20} color={colors.accent} />
                <Text style={styles.addText}>library</Text>
              </PressableScale>
              {Platform.OS !== 'web' ? (
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel="take a photo"
                  pressedScale={0.96}
                  onPress={takePhoto}
                  style={[styles.tile, styles.addTile]}
                >
                  <Icon ios="camera" md="photo_camera" size={20} color={colors.accent} />
                  <Text style={styles.addText}>camera</Text>
                </PressableScale>
              ) : null}
            </>
          ) : null}
        </ScrollView>
        {detail.my_visits.length && room > 0 ? (
          <>
            <Text style={styles.hint}>or use your plates from here</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tiles}>
              {detail.my_visits.map((v) => {
                const uri = plateUrls.get(v.food_path);
                return (
                  <PressableScale
                    key={v.id}
                    accessibilityRole="button"
                    accessibilityLabel={`add your plate from ${shortDate(v.eaten_on)}`}
                    pressedScale={0.96}
                    onPress={() => addPlate(v.food_path)}
                    style={styles.plateTile}
                  >
                    <Image
                      source={uri ? { uri } : undefined}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      transition={imageFade(160)}
                    />
                    <View style={styles.plateAdd}>
                      <Icon ios="plus" md="add" size={12} color="#FFFFFF" />
                    </View>
                  </PressableScale>
                );
              })}
            </ScrollView>
          </>
        ) : null}
      </View>

      <View style={styles.block}>
        <Text style={styles.label}>the review</Text>
        <TextInput
          value={body}
          onChangeText={(t) => setBody(t.slice(0, BODY_MAX))}
          placeholder="what was good, what to skip, the vibe"
          placeholderTextColor={colors.textFaint}
          selectionColor={colors.accent}
          multiline
          maxLength={BODY_MAX}
          textAlignVertical="top"
          style={styles.body}
          accessibilityLabel="review text"
        />
        {body.length > BODY_MAX - 100 ? (
          <Text style={styles.hint}>
            {body.length}/{BODY_MAX}
          </Text>
        ) : null}
      </View>

      <View style={styles.block}>
        <View style={styles.labelRow}>
          <Text style={styles.label}>what to order</Text>
          <Text style={styles.hint}>
            {dishes.length}/{REVIEW_MAX_DISHES}
          </Text>
        </View>
        {dishes.length ? (
          <View style={styles.dishes}>
            {dishes.map((d) => (
              <PressableScale
                key={d}
                accessibilityRole="button"
                accessibilityLabel={`remove ${d}`}
                pressedScale={0.95}
                onPress={() => {
                  buzz.tick();
                  setDishes((prev) => prev.filter((x) => x !== d));
                }}
                style={styles.dish}
              >
                <Text style={styles.dishText}>{d}</Text>
                <Icon ios="xmark" md="close" size={10} color={colors.accent} />
              </PressableScale>
            ))}
          </View>
        ) : null}
        {dishes.length < REVIEW_MAX_DISHES ? (
          <TextInput
            value={dish}
            onChangeText={(t) => setDish(t.slice(0, DISH_MAX))}
            placeholder="add a dish, like spicy miso ramen"
            placeholderTextColor={colors.textFaint}
            selectionColor={colors.accent}
            autoCapitalize="none"
            returnKeyType="done"
            blurOnSubmit={false}
            onSubmitEditing={commitDish}
            maxLength={DISH_MAX}
            style={styles.input}
            accessibilityLabel="dish name"
          />
        ) : null}
      </View>

      <View style={styles.block}>
        <Text style={styles.label}>price</Text>
        <View style={styles.chips}>
          {[1, 2, 3, 4].map((p) => (
            <Chip key={p} label={priceLabel(p)} active={price === p} onPress={() => setPrice(price === p ? null : p)} />
          ))}
        </View>
      </View>

      <View style={styles.block}>
        <Text style={styles.label}>cuisine</Text>
        <View style={styles.chips}>
          <Chip
            label={cuisine ?? 'pick a cuisine'}
            ios="fork.knife"
            md="restaurant"
            active={!!cuisine}
            onPress={() => {
              Keyboard.dismiss();
              setCuisineOpen(true);
            }}
          />
        </View>
      </View>

      <View style={styles.block}>
        <View style={styles.labelRow}>
          <Text style={styles.label}>good for</Text>
          <Text style={styles.hint}>
            {vibes.length}/{MAX_VIBES}
          </Text>
        </View>
        <View style={styles.chips}>
          {VIBES.map((v) => (
            <Chip
              key={v.value}
              label={`${v.emoji} ${v.label}`}
              active={vibes.includes(v.value)}
              onPress={() => setVibes((prev) => toggleVibe(prev, v.value))}
            />
          ))}
        </View>
      </View>

      <ErrorLine text={error} />
      <Button
        label={mine ? 'save changes' : 'post review'}
        disabled={!ready}
        loading={saving}
        onPress={submit}
      />
      {!ready && !saving ? (
        <Text style={[styles.hint, styles.center]}>
          {uploading
            ? 'uploading photos…'
            : missing > 0
              ? `a review needs at least ${REVIEW_MIN_PHOTOS} photos`
              : 'write a few words to post'}
        </Text>
      ) : null}
      {mine ? <Button label="delete review" variant="plain" size="sm" onPress={remove} /> : null}
      <CuisineSheet
        open={cuisineOpen}
        value={cuisine}
        none="not sure"
        other
        onClose={() => setCuisineOpen(false)}
        onPick={(next) => {
          setCuisine(next);
          setCuisineOpen(false);
        }}
      />
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    paddingTop: space.sm,
    gap: space.xl,
  },
  skeleton: {
    gap: space.lg,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  barSide: {
    minWidth: 72,
  },
  barRight: {
    alignItems: 'flex-end',
  },
  barTitle: {
    ...type.name,
    color: c.text,
  },
  cancel: {
    ...type.body,
    color: c.textMuted,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  flex: {
    flex: 1,
    gap: 2,
  },
  place: {
    ...type.title,
    color: c.text,
  },
  muted: {
    ...type.meta,
    color: c.textMuted,
  },
  block: {
    gap: space.sm,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  label: {
    ...type.label,
    color: c.textMuted,
  },
  hint: {
    ...type.meta,
    fontSize: 12,
    color: c.textFaint,
  },
  hintNeeded: {
    color: c.accent,
  },
  center: {
    textAlign: 'center',
    marginTop: -space.md,
  },
  tiles: {
    gap: space.sm,
  },
  tile: {
    width: TILE,
    height: TILE,
    borderRadius: radii.md,
    overflow: 'hidden',
    backgroundColor: c.fill,
  },
  tileRemove: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addTile: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: c.hairline,
    backgroundColor: 'transparent',
  },
  addText: {
    ...type.meta,
    fontSize: 12,
    color: c.accent,
  },
  plateTile: {
    width: 64,
    height: 64,
    borderRadius: radii.sm,
    overflow: 'hidden',
    backgroundColor: c.skeleton,
  },
  plateAdd: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    minHeight: 120,
    borderRadius: radii.md,
    backgroundColor: c.fill,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.md,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    color: c.text,
  },
  input: {
    height: 46,
    borderRadius: radii.md,
    backgroundColor: c.fill,
    paddingHorizontal: space.lg,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: c.text,
  },
  dishes: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  dish: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: c.accentSoft,
  },
  dishText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: c.accent,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
}));
