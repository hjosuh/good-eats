import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { ErrorLine, listTitle } from '@/components/recs/kit';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii, space, type } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import {
  addToList,
  browseLists,
  createList,
  myWantList,
  removeFromList,
  reviewPhotoUrl,
  setWant,
  type ListVisibility,
  type PlaceList,
} from '@/lib/recs';

export const VISIBILITY: { value: ListVisibility; label: string }[] = [
  { value: 'private', label: 'just me' },
  { value: 'foodies', label: 'foodies' },
  { value: 'public', label: 'everyone' },
];

const TITLE_MAX = 60;

/** Your lists with a check on the ones that have this spot; tap to add or remove, or start a new list. */
export function AddToListSheet({
  open,
  placeId,
  name,
  onClose,
  onWantChange,
}: {
  open: boolean;
  placeId: string;
  name: string;
  onClose: () => void;
  onWantChange?: (want: boolean) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const [lists, setLists] = useState<PlaceList[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [emoji, setEmoji] = useState('');
  const [visibility, setVisibility] = useState<ListVisibility>('foodies');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live = useRef(true);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    setCreating(false);
    setTitle('');
    setEmoji('');
    setVisibility('foodies');
    setError(null);
    let current = true;
    (async () => {
      let found = await browseLists('mine', { place: placeId });
      if (!found.some((l) => l.kind === 'want')) {
        await myWantList();
        found = await browseLists('mine', { place: placeId });
      }
      if (current) setLists(found);
    })().catch((err) => {
      if (!current) return;
      setLists([]);
      setError(errorText(err, 'could not load your lists.'));
    });
    return () => {
      current = false;
    };
  }, [open, placeId]);

  function patch(id: string, has: boolean) {
    setLists((prev) =>
      prev?.map((l) => (l.id === id ? { ...l, has_place: has, can_remove: has, item_count: (l.item_count ?? 0) + (has ? 1 : -1) } : l)) ??
      prev
    );
  }

  async function toggle(list: PlaceList) {
    if (!user) return;
    const has = !list.has_place;
    if (!has && list.can_remove === false) {
      buzz.error();
      setError('someone else added this spot, so only they or whoever made the list can take it off.');
      return;
    }
    buzz.tick();
    setError(null);
    patch(list.id, has);
    if (list.kind === 'want') onWantChange?.(has);
    try {
      if (list.kind === 'want') await setWant(placeId, has);
      else if (has) await addToList(list.id, placeId, user.id);
      else await removeFromList(list.id, placeId);
    } catch (err) {
      if (!live.current) return;
      patch(list.id, !has);
      if (list.kind === 'want') onWantChange?.(!has);
      buzz.error();
      setError(errorText(err, 'could not update that list.'));
    }
  }

  async function create() {
    const clean = title.trim();
    if (!clean || !user || saving) return;
    setSaving(true);
    setError(null);
    try {
      const list = await createList({
        title: clean,
        emoji: [...emoji.trim()].slice(0, 2).join('') || null,
        description: null,
        visibility,
      });
      await addToList(list.id, placeId, user.id);
      if (!live.current) return;
      buzz.success();
      setLists((prev) => [
        ...(prev ?? []).filter((l) => l.kind === 'want'),
        { ...list, item_count: 1, has_place: true, can_remove: true, is_member: false },
        ...(prev ?? []).filter((l) => l.kind !== 'want'),
      ]);
      setCreating(false);
      setTitle('');
      setEmoji('');
    } catch (err) {
      if (!live.current) return;
      buzz.error();
      setError(errorText(err, 'could not make that list.'));
    } finally {
      if (live.current) setSaving(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose}>
      <Text style={styles.title}>save {name.toLowerCase()}</Text>
      <Text style={styles.sub}>to want to try or one of your lists</Text>

      {lists === null ? (
        <Skeleton style={styles.skeleton}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.row}>
              <Bone w={36} h={36} r={radii.sm} />
              <Bone w={[110, 140, 90][i]} h={12} />
            </View>
          ))}
        </Skeleton>
      ) : (
        <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled">
          {lists.map((list, i) => (
            <PressableScale
              key={list.id}
              accessibilityRole="checkbox"
              accessibilityLabel={listTitle(list)}
              accessibilityState={{ checked: !!list.has_place }}
              pressedScale={0.985}
              onPress={() => toggle(list)}
              style={[styles.row, i > 0 && styles.divider]}
            >
              <View style={styles.cover}>
                {list.kind === 'want' ? (
                  <Icon ios="bookmark.fill" md="bookmark" size={16} color={colors.accent} />
                ) : list.photo_path ? (
                  <Image
                    source={{ uri: reviewPhotoUrl(list.photo_path) }}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                  />
                ) : (
                  <Text style={styles.emoji}>{list.emoji || '🍽️'}</Text>
                )}
              </View>
              <View style={styles.rowText}>
                <Text style={styles.name} numberOfLines={1}>
                  {list.kind === 'want' ? 'want to try' : list.title.toLowerCase()}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {list.item_count ?? 0} {(list.item_count ?? 0) === 1 ? 'spot' : 'spots'}
                  {list.is_member ? ' · shared with you' : list.visibility === 'private' ? ' · just you' : ''}
                </Text>
              </View>
              <View style={[styles.check, list.has_place && styles.checkOn]}>
                {list.has_place ? <Icon ios="checkmark" md="check" size={13} color={colors.onAccent} /> : null}
              </View>
            </PressableScale>
          ))}
        </ScrollView>
      )}

      {creating ? (
        <View style={styles.form}>
          <View style={styles.formRow}>
            <TextInput
              value={emoji}
              onChangeText={(t) => setEmoji([...t].slice(-2).join(''))}
              placeholder="🍜"
              placeholderTextColor={colors.textFaint}
              selectionColor={colors.accent}
              style={[styles.input, styles.emojiInput]}
              accessibilityLabel="list emoji"
            />
            <TextInput
              value={title}
              onChangeText={(t) => setTitle(t.slice(0, TITLE_MAX))}
              placeholder="list name, like date night"
              placeholderTextColor={colors.textFaint}
              selectionColor={colors.accent}
              autoCapitalize="none"
              autoFocus
              maxLength={TITLE_MAX}
              returnKeyType="done"
              onSubmitEditing={create}
              style={[styles.input, styles.titleInput]}
              accessibilityLabel="list name"
            />
          </View>
          <Segmented options={VISIBILITY} value={visibility} onChange={setVisibility} tone="raised" />
          <Button label="make list and save" loading={saving} disabled={!title.trim()} onPress={create} />
        </View>
      ) : (
        <Button
          label="new list"
          variant="secondary"
          icon={<Icon ios="plus" md="add" size={16} color={colors.text} />}
          onPress={() => {
            buzz.tick();
            setCreating(true);
          }}
          style={styles.newBtn}
        />
      )}
      <ErrorLine text={error} />
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  title: {
    ...type.title,
    color: c.text,
  },
  sub: {
    ...type.meta,
    color: c.textMuted,
    marginTop: 2,
  },
  skeleton: {
    marginTop: space.md,
  },
  scroll: {
    maxHeight: 280,
    marginTop: space.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 56,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  cover: {
    width: 36,
    height: 36,
    borderRadius: radii.sm,
    backgroundColor: c.fill,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: {
    fontSize: 18,
  },
  rowText: {
    flex: 1,
  },
  name: {
    ...type.name,
    color: c.text,
  },
  meta: {
    ...type.meta,
    color: c.textMuted,
  },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: c.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: {
    backgroundColor: c.accent,
    borderColor: c.accent,
  },
  form: {
    marginTop: space.md,
    gap: space.md,
  },
  formRow: {
    flexDirection: 'row',
    gap: space.sm,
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
  emojiInput: {
    width: 56,
    paddingHorizontal: 0,
    textAlign: 'center',
    fontSize: 20,
  },
  titleInput: {
    flex: 1,
  },
  newBtn: {
    marginTop: space.md,
  },
}));
