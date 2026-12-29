import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { ErrorLine } from '@/components/recs/kit';
import { VISIBILITY } from '@/components/recs/AddToListSheet';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii, space, type } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import {
  createList,
  discardReviewPhotos,
  reviewPhotoUrl,
  updateList,
  uploadReviewPhoto,
  type ListVisibility,
  type PlaceList,
} from '@/lib/recs';
import type { Shot } from '@/lib/upload';

const TITLE_MAX = 60;
const NOTE_MAX = 280;

/** Make a new list, or change the name, photo and audience of one you own. Want to try only changes who can see it. */
export function ListFormSheet({
  open,
  list,
  onClose,
  onSaved,
}: {
  open: boolean;
  list?: PlaceList | null;
  onClose: () => void;
  onSaved: (list: PlaceList) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const want = list?.kind === 'want';
  const [emoji, setEmoji] = useState('');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [visibility, setVisibility] = useState<ListVisibility>('foodies');
  // The saved photo's path, a photo just picked (uploaded on save), or none.
  const [photo, setPhoto] = useState<string | Shot | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setEmoji(list?.emoji ?? '');
    setTitle(list?.title ?? '');
    setNote(list?.description ?? '');
    setVisibility(list?.visibility ?? 'foodies');
    setPhoto(list?.photo_path ?? null);
    setError(null);
  }, [open, list]);

  async function pickPhoto() {
    if (saving) return;
    buzz.tick();
    setError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
      const asset = result.assets?.[0];
      if (!result.canceled && asset) setPhoto({ uri: asset.uri, width: asset.width });
    } catch (err) {
      setError(errorText(err, 'could not choose a photo.'));
    }
  }

  async function save() {
    const clean = title.trim();
    if ((!clean && !want) || saving || !user) return;
    setSaving(true);
    setError(null);
    const fields = {
      emoji: [...emoji.trim()].slice(0, 2).join('') || null,
      description: note.trim() || null,
      visibility,
    };
    const before = list?.photo_path ?? null;
    let uploaded: string | null = null;
    try {
      if (!want && photo && typeof photo !== 'string') uploaded = await uploadReviewPhoto(user.id, photo);
      const next = uploaded ?? (typeof photo === 'string' ? photo : null);
      const photoPatch = next === before ? null : { photo_path: next };
      if (list) {
        const patch = want ? { visibility } : { ...fields, ...photoPatch, title: clean };
        await updateList(list.id, patch);
        if (!want && photoPatch && before) discardReviewPhotos([before]).catch(() => {});
        onSaved({ ...list, ...patch, featured: visibility === 'public' ? list.featured : false });
      } else {
        onSaved(await createList({ ...fields, ...photoPatch, title: clean }));
      }
      buzz.success();
      onClose();
    } catch (err) {
      if (uploaded) discardReviewPhotos([uploaded]).catch(() => {});
      buzz.error();
      setError(errorText(err, 'could not save that list.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose}>
      <Text style={styles.title}>{list ? 'edit list' : 'new list'}</Text>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.form}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {want ? null : (
          <>
            <View style={styles.row}>
              <TextInput
                value={emoji}
                onChangeText={(t) => setEmoji([...t].slice(-2).join(''))}
                placeholder="🍜"
                placeholderTextColor={colors.textFaint}
                selectionColor={colors.accent}
                style={[styles.input, styles.emoji]}
                accessibilityLabel="list emoji"
              />
              <TextInput
                value={title}
                onChangeText={(t) => setTitle(t.slice(0, TITLE_MAX))}
                placeholder="list name, like date night"
                placeholderTextColor={colors.textFaint}
                selectionColor={colors.accent}
                autoCapitalize="none"
                autoFocus={!list}
                maxLength={TITLE_MAX}
                style={[styles.input, styles.flex]}
                accessibilityLabel="list name"
              />
            </View>
            <TextInput
              value={note}
              onChangeText={(t) => setNote(t.slice(0, NOTE_MAX))}
              placeholder="what's it for? (optional)"
              placeholderTextColor={colors.textFaint}
              selectionColor={colors.accent}
              autoCapitalize="none"
              multiline
              maxLength={NOTE_MAX}
              textAlignVertical="top"
              style={[styles.input, styles.note]}
              accessibilityLabel="list description"
            />
            <View style={styles.photoRow}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={photo ? 'change list photo' : 'add a list photo'}
                pressedScale={0.985}
                onPress={pickPhoto}
                style={styles.photoPick}
              >
                <View style={styles.photo}>
                  {photo ? (
                    <Image
                      source={{ uri: typeof photo === 'string' ? reviewPhotoUrl(photo) : photo.uri }}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                    />
                  ) : (
                    <Icon ios="photo" md="add_photo_alternate" size={20} color={colors.textMuted} />
                  )}
                </View>
                <View style={styles.flex}>
                  <Text style={styles.photoTitle}>{photo ? 'change photo' : 'add a photo'}</Text>
                  <Text style={styles.hint}>{photo ? 'this is the list’s cover' : 'the cover for this list (optional)'}</Text>
                </View>
              </PressableScale>
              {photo ? (
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel="remove list photo"
                  hitSlop={10}
                  onPress={() => {
                    if (saving) return;
                    buzz.tick();
                    setPhoto(null);
                  }}
                >
                  <Text style={styles.photoRemove}>remove</Text>
                </PressableScale>
              ) : null}
            </View>
          </>
        )}
        <Text style={styles.label}>who can see it</Text>
        <Segmented options={VISIBILITY} value={visibility} onChange={setVisibility} tone="raised" />
        {list?.featured && visibility !== 'public' ? (
          <Text style={styles.hint}>featured lists have to stay public, so this one leaves featured.</Text>
        ) : null}
        <Button
          label={list ? 'save' : 'make list'}
          loading={saving}
          disabled={!want && !title.trim()}
          onPress={save}
        />
        <ErrorLine text={error} />
      </ScrollView>
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  title: {
    ...type.title,
    color: c.text,
  },
  scroll: {
    marginTop: space.lg,
    flexGrow: 0,
    flexShrink: 1,
  },
  form: {
    gap: space.md,
  },
  row: {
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
  emoji: {
    width: 56,
    paddingHorizontal: 0,
    textAlign: 'center',
    fontSize: 20,
  },
  flex: {
    flex: 1,
  },
  note: {
    height: 84,
    paddingTop: space.md,
  },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  photoPick: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  photo: {
    width: 75,
    height: 60,
    borderRadius: radii.sm,
    backgroundColor: c.fill,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoTitle: {
    ...type.name,
    color: c.text,
  },
  photoRemove: {
    ...type.meta,
    color: c.textMuted,
  },
  label: {
    ...type.label,
    color: c.textMuted,
    marginTop: space.xs,
  },
  hint: {
    ...type.meta,
    fontSize: 12,
    color: c.textFaint,
  },
}));
