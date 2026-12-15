import { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import { PlacePicker } from '@/components/PlacePicker';
import { SongPicker } from '@/components/SongPicker';
import { TagFoodiesSheet, withNames } from '@/components/TagFoodiesSheet';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Sheet } from '@/components/ui/Sheet';
import { TextField } from '@/components/ui/TextField';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { space, type } from '@/constants/theme';
import { confirmDestructive } from '@/lib/confirm';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import { deletePlate, setPlateTags, updatePlate, type PlateEdit } from '@/lib/plates';
import type { MiniProfile } from '@/lib/recs';
import type { Post } from '@/lib/types';

type Step = 'menu' | 'caption';
type Picker = 'place' | 'song' | 'tags' | null;

/**
 * The `…` menu on your own plate: edit the caption, change or remove the location and song, change who you ate
 * with, or delete it.
 * `onEdited` gets the changed columns so the caller can show them at once; `onDeleted` fires once it's gone.
 */
export function OwnPlateSheet({
  post,
  onClose,
  onEdited,
  onDeleted,
}: {
  post: Post | null;
  onClose: () => void;
  onEdited: (postId: string, patch: Partial<Post>) => void;
  onDeleted: (postId: string) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [shown, setShown] = useState<Post | null>(post);
  const [step, setStep] = useState<Step>('menu');
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Pickers are full-screen modals, so they open once the sheet has finished closing.
  const [nextPicker, setNextPicker] = useState<Picker>(null);
  const [picker, setPicker] = useState<Picker>(null);

  const taggedPeople: MiniProfile[] = (shown?.tags ?? []).map((tag) => ({
    id: tag.user_id,
    username: tag.profiles?.username ?? 'foodie',
    display_name: tag.profiles?.display_name ?? null,
    avatar_url: null,
  }));

  if (post && post !== shown) {
    setShown(post);
    setStep('menu');
    setCaption(post.caption ?? '');
    setBusy(null);
    setError(null);
  }

  async function save(key: string, edit: PlateEdit, target = shown) {
    if (!target || busy) return;
    setBusy(key);
    setError(null);
    try {
      const patch = await updatePlate(target.id, edit);
      buzz.success();
      onEdited(target.id, patch);
      if (post) onClose();
    } catch (err) {
      buzz.error();
      const message = errorText(err, 'could not save that.');
      // A location or song picked after the sheet closed has nowhere else to show its error.
      if (post) setError(message);
      else Alert.alert('could not save that', message);
    } finally {
      setBusy(null);
    }
  }

  async function saveTags(picked: MiniProfile[], target = shown) {
    if (!target) return;
    setBusy('tags');
    try {
      const tags = await setPlateTags(target.id, target.tags ?? [], picked);
      buzz.success();
      onEdited(target.id, { tags });
    } catch (err) {
      buzz.error();
      Alert.alert('could not save that', errorText(err, 'could not change who you ate with.'));
    } finally {
      setBusy(null);
    }
  }

  function remove() {
    if (!shown || busy) return;
    const target = shown;
    confirmDestructive(
      'delete this plate?',
      'it disappears for everyone, with its comments and reactions. this can’t be undone.',
      'delete',
      async () => {
        setBusy('delete');
        setError(null);
        try {
          await deletePlate(target);
          buzz.success();
          onDeleted(target.id);
          onClose();
        } catch (err) {
          buzz.error();
          setError(errorText(err, 'could not delete this plate.'));
        } finally {
          setBusy(null);
        }
      }
    );
  }

  function openPicker(which: Exclude<Picker, null>) {
    buzz.tick();
    setNextPicker(which);
    onClose();
  }

  function row(
    label: string,
    onPress: () => void,
    opts: { key: string; icon: [SFSymbol, AndroidSymbol]; danger?: boolean; first?: boolean; detail?: string | null }
  ) {
    return (
      <PressableScale
        key={opts.key}
        accessibilityRole="button"
        accessibilityLabel={opts.detail ? `${label}, ${opts.detail}` : label}
        pressedScale={0.985}
        disabled={!!busy}
        onPress={onPress}
        style={[styles.row, !opts.first && styles.divider]}
      >
        <Icon ios={opts.icon[0]} md={opts.icon[1]} size={18} color={opts.danger ? colors.danger : colors.textMuted} />
        <View style={styles.rowText}>
          <Text style={[styles.label, opts.danger && styles.danger]}>{label}</Text>
          {opts.detail ? (
            <Text style={styles.detail} numberOfLines={1}>
              {opts.detail}
            </Text>
          ) : null}
        </View>
        {busy === opts.key ? <ActivityIndicator color={colors.textMuted} /> : null}
      </PressableScale>
    );
  }

  return (
    <>
      <Sheet
        open={!!post}
        onClose={onClose}
        onClosed={() => {
          if (nextPicker) setPicker(nextPicker);
          setNextPicker(null);
        }}
      >
        {step === 'caption' ? (
          <View style={styles.captionStep}>
            <Text style={styles.title}>edit caption</Text>
            <TextField
              tone="raised"
              value={caption}
              onChangeText={setCaption}
              maxLength={140}
              placeholder="add a caption..."
              autoFocus
              returnKeyType="done"
              onSubmitEditing={() => save('caption', { caption })}
              accessibilityLabel="caption"
            />
            <View style={styles.captionActions}>
              <Button label="cancel" variant="secondary" size="sm" disabled={!!busy} onPress={() => setStep('menu')} />
              <Button
                label="save"
                size="sm"
                loading={busy === 'caption'}
                disabled={caption.trim() === (shown?.caption ?? '').trim()}
                onPress={() => save('caption', { caption })}
              />
            </View>
          </View>
        ) : (
          <>
            <Text style={styles.title}>your plate</Text>
            <View style={styles.list}>
              {row(shown?.caption ? 'edit caption' : 'add a caption', () => setStep('caption'), {
                key: 'caption-open',
                first: true,
                icon: ['text.bubble', 'edit'],
                detail: shown?.caption,
              })}
              {row(shown?.location_name ? 'change location' : 'add a location', () => openPicker('place'), {
                key: 'place-open',
                icon: ['mappin.and.ellipse', 'place'],
                detail: shown?.location_name,
              })}
              {shown?.location_name
                ? row('remove location', () => save('place', { place: null }), {
                    key: 'place',
                    icon: ['mappin.slash', 'location_off'],
                  })
                : null}
              {row(shown?.apple_music_title ? 'change song' : 'add a song', () => openPicker('song'), {
                key: 'song-open',
                icon: ['music.note', 'music_note'],
                detail: shown?.apple_music_title,
              })}
              {shown?.apple_music_url
                ? row('remove song', () => save('song', { song: null }), {
                    key: 'song',
                    icon: ['speaker.slash', 'music_off'],
                  })
                : null}
              {row(shown?.tags?.length ? 'change who you ate with' : 'tag who you ate with', () => openPicker('tags'), {
                key: 'tags-open',
                icon: ['person.2', 'group'],
                detail: shown?.tags?.length ? withNames(taggedPeople.map((p) => p.display_name || p.username)) : null,
              })}
              {row('delete plate', remove, { key: 'delete', danger: true, icon: ['trash', 'delete'] })}
            </View>
          </>
        )}
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
      </Sheet>

      <PlacePicker
        visible={picker === 'place'}
        onClose={() => setPicker(null)}
        onSelect={(place) => {
          setPicker(null);
          save('place', { place }, shown);
        }}
      />
      <TagFoodiesSheet
        open={picker === 'tags'}
        selected={taggedPeople}
        onClose={() => setPicker(null)}
        onDone={(picked) => {
          setPicker(null);
          saveTags(picked, shown);
        }}
      />
      <SongPicker
        visible={picker === 'song'}
        onClose={() => setPicker(null)}
        onSelect={(song) => {
          setPicker(null);
          save('song', { song }, shown);
        }}
      />
    </>
  );
}

const useStyles = makeStyles((c) => ({
  title: {
    ...type.title,
    color: c.text,
  },
  list: {
    marginTop: space.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 52,
    paddingVertical: space.xs,
  },
  rowText: {
    flex: 1,
    gap: 1,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  label: {
    ...type.body,
    fontSize: 16,
    color: c.text,
  },
  detail: {
    ...type.meta,
    color: c.textMuted,
  },
  danger: {
    color: c.danger,
  },
  captionStep: {
    gap: space.md,
  },
  captionActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: space.sm,
  },
  error: {
    ...type.meta,
    color: c.danger,
    textAlign: 'center',
    marginTop: space.md,
  },
}));
