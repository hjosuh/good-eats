import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import { AttachmentRow } from '@/components/AttachmentRow';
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
import { placeOfPost, type PinnedPlace, type Place } from '@/lib/places';
import type { Song } from '@/lib/postMetadata';
import { setPlateTags } from '@/lib/plates';
import { deletePlate, savePlatePhoto, updatePlate, type PlateEdit, type PlatePhoto } from '@/lib/posts';
import type { MiniProfile } from '@/lib/recs';
import type { Post } from '@/lib/types';

type Target = { post: Post };
type Step = 'menu' | 'edit';
type Picker = 'place' | 'song' | 'tags' | null;
type Draft = {
  caption: string;
  dish: string;
  place: Place | null;
  song: Song | null;
  tags: MiniProfile[];
  /** Set once the location or song is changed, so untouched ones are never rewritten. */
  newPlace?: PinnedPlace | null;
  newSong?: Song | null;
  /** Set once who you ate with is changed. */
  newTags?: MiniProfile[];
};

function draftOf(post: Post): Draft {
  return {
    caption: post.caption ?? '',
    dish: post.dish ?? '',
    place: placeOfPost(post),
    song: post.apple_music_url
      ? {
          url: post.apple_music_url,
          title: post.apple_music_title || 'apple music',
          artist: post.apple_music_artist ?? '',
          artworkUrl: post.apple_music_artwork_url,
        }
      : null,
    tags: (post.tags ?? []).map((tag) => ({
      id: tag.user_id,
      username: tag.profiles?.username ?? 'foodie',
      display_name: tag.profiles?.display_name ?? null,
      avatar_url: null,
    })),
  };
}

/**
 * The "…" menu on your own plates: save its photos to your phone, edit the caption, location, song or who you ate
 * with, or delete the plate. Render `sheet` inside the same tree as the plate (so it stacks over the plate viewer) and
 * call `open(post)`.
 */
export function usePlateMenu({
  onEdited,
  onDeleted,
}: {
  onEdited?: (post: Post) => void;
  /** Fires once the sheet has fully closed, so the caller can close the screen the plate was on. */
  onDeleted?: (post: Post) => void;
}) {
  const [target, setTarget] = useState<Target | null>(null);
  const handlers = useRef({ onEdited, onDeleted });
  handlers.current = { onEdited, onDeleted };
  const open = useCallback((post: Post) => {
    buzz.tick();
    setTarget({ post });
  }, []);
  const sheet = (
    <PlateMenu
      target={target}
      onEdited={(post) => handlers.current.onEdited?.(post)}
      onDeleted={(post) => handlers.current.onDeleted?.(post)}
      onClosed={() => setTarget(null)}
    />
  );
  return { open, sheet };
}

function PlateMenu({
  target,
  onEdited,
  onDeleted,
  onClosed,
}: {
  target: Target | null;
  onEdited: (post: Post) => void;
  onDeleted: (post: Post) => void;
  /** Lets the hook forget the plate, so a remounted menu (the viewer opening again) starts closed. */
  onClosed: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [shown, setShown] = useState<Target | null>(target);
  const [visible, setVisible] = useState(!!target);
  const [step, setStep] = useState<Step>('menu');
  const [draft, setDraft] = useState<Draft | null>(target ? draftOf(target.post) : null);
  const [picker, setPicker] = useState<Picker>(null);
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Keyed by plate and photo, so a save that lands after the menu moved on never marks another plate.
  const [saving, setSaving] = useState<string | null>(null);
  const [savedPhotos, setSavedPhotos] = useState<string[]>([]);
  const shownTarget = useRef(target);
  shownTarget.current = shown;
  const deleted = useRef<Post | null>(null);

  if (target && target !== shown) {
    setShown(target);
    setVisible(true);
    setStep('menu');
    setDraft(draftOf(target.post));
    setPicker(null);
    setBusy(null);
    setSavedPhotos([]);
    setError(null);
  }

  const post = shown?.post ?? null;

  function close() {
    if (busy) return;
    setPicker(null);
    setVisible(false);
  }

  async function savePhoto(which: PlatePhoto) {
    if (!post || busy || saving) return;
    const key = `${post.id}:${which}`;
    const from = shown;
    setSaving(key);
    setError(null);
    try {
      await savePlatePhoto(post, which);
      buzz.success();
      setSavedPhotos((current) => [...current, key]);
    } catch (err) {
      if (shownTarget.current === from) {
        buzz.error();
        setError(errorText(err, 'could not save that photo.'));
      }
    } finally {
      setSaving(null);
    }
  }

  function photoRow(which: PlatePhoto, first = false) {
    const key = `${post?.id}:${which}`;
    const name = which === 'food' ? 'food photo' : 'selfie';
    const done = savedPhotos.includes(key);
    return row(done ? `${name} saved` : `save ${name}`, () => savePhoto(which), {
      first,
      loading: saving === key,
      disabled: done,
      icon: done ? ['checkmark', 'check'] : ['square.and.arrow.down', 'download'],
    });
  }

  function remove() {
    if (!post || busy) return;
    confirmDestructive(
      'delete this plate?',
      "it'll be gone for good, along with its comments and reactions.",
      'delete',
      async () => {
        setBusy('delete');
        setError(null);
        try {
          await deletePlate(post);
          buzz.success();
          deleted.current = post;
          setBusy(null);
          setVisible(false);
        } catch (err) {
          buzz.error();
          setError(errorText(err, 'could not delete that plate.'));
          setBusy(null);
        }
      }
    );
  }

  async function save() {
    if (!post || !draft || busy) return;
    const edit: PlateEdit = { caption: draft.caption, dish: draft.dish };
    if (draft.newPlace !== undefined) edit.place = draft.newPlace;
    if (draft.newSong !== undefined) edit.song = draft.newSong;
    setBusy('save');
    setError(null);
    try {
      const saved = await updatePlate(post.id, edit);
      // Tags live in their own table, so they save after the plate; the plate's own edits stand either way.
      const tags = draft.newTags ? await setPlateTags(post.id, post.tags ?? [], draft.newTags) : post.tags;
      buzz.success();
      onEdited({ ...saved, tags });
      setBusy(null);
      setVisible(false);
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not save that.'));
      setBusy(null);
    }
  }

  function row(
    label: string,
    onPress: () => void,
    opts: { icon: [SFSymbol, AndroidSymbol]; loading?: boolean; disabled?: boolean; danger?: boolean; first?: boolean }
  ) {
    return (
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={label}
        pressedScale={0.985}
        disabled={!!busy || !!saving || opts.disabled}
        onPress={onPress}
        style={[styles.row, !opts.first && styles.divider]}
      >
        <Icon ios={opts.icon[0]} md={opts.icon[1]} size={18} color={opts.danger ? colors.danger : colors.textMuted} />
        <Text style={[styles.label, opts.danger && styles.danger]}>{label}</Text>
        {opts.loading ? <ActivityIndicator color={colors.textMuted} /> : null}
      </PressableScale>
    );
  }

  return (
    <Sheet
      open={visible}
      onClose={close}
      onClosed={() => {
        const gone = deleted.current;
        deleted.current = null;
        onClosed();
        if (gone) onDeleted(gone);
      }}
    >
      {step === 'menu' || !draft ? (
        <>
          <Text style={styles.title}>your plate</Text>
          <View style={styles.list}>
            {post?.food_path ? photoRow('food', true) : null}
            {post?.selfie_path ? photoRow('selfie') : null}
            {row(
              'edit plate',
              () => {
                buzz.tick();
                setError(null);
                setStep('edit');
              },
              { first: !post?.food_path && !post?.selfie_path, icon: ['pencil', 'edit'] }
            )}
            {row('delete plate', remove, { loading: busy === 'delete', danger: true, icon: ['trash', 'delete'] })}
          </View>
        </>
      ) : (
        <>
          <Text style={styles.title}>edit plate</Text>
          <View style={styles.form}>
            <TextField
              tone="raised"
              value={draft.caption}
              onChangeText={(caption) => setDraft({ ...draft, caption })}
              maxLength={140}
              placeholder="add a caption..."
              accessibilityLabel="caption"
              returnKeyType="done"
              submitBehavior="blurAndSubmit"
              editable={!busy}
            />
            <TextField
              tone="raised"
              value={draft.dish}
              onChangeText={(dish) => setDraft({ ...draft, dish })}
              maxLength={40}
              placeholder="what did you get?"
              accessibilityLabel="what you ordered"
              returnKeyType="done"
              submitBehavior="blurAndSubmit"
              editable={!busy}
            />
            <AttachmentRow
              tone="raised"
              ios="mappin.and.ellipse"
              md="place"
              placeholder="add a location"
              title={draft.place?.name}
              detail={draft.place?.address}
              clearLabel="remove location"
              disabled={!!busy}
              onPress={() => setPicker('place')}
              onClear={() => setDraft({ ...draft, place: null, newPlace: null })}
            />
            <AttachmentRow
              tone="raised"
              ios="music.note"
              md="music_note"
              placeholder="search apple music"
              title={draft.song?.title}
              detail={draft.song?.artist}
              artworkUrl={draft.song?.artworkUrl}
              clearLabel="remove song"
              disabled={!!busy}
              onPress={() => setPicker('song')}
              onClear={() => setDraft({ ...draft, song: null, newSong: null })}
            />
            <AttachmentRow
              tone="raised"
              ios="person.2"
              md="group"
              placeholder="who did you eat with?"
              title={draft.tags.length ? `with ${withNames(draft.tags.map((t) => t.display_name || t.username))}` : null}
              detail={draft.tags.length ? 'they see it on their calendar' : null}
              clearLabel="remove tags"
              disabled={!!busy}
              onPress={() => setPicker('tags')}
              onClear={() => setDraft({ ...draft, tags: [], newTags: [] })}
            />
          </View>
          <Button label="save changes" loading={busy === 'save'} onPress={save} style={styles.save} />
        </>
      )}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}

      {/* Nested in the sheet so they present over it; the sheet's draft waits underneath. */}
      <PlacePicker
        visible={picker === 'place'}
        onClose={() => setPicker(null)}
        onSelect={(chosen) => {
          if (draft) setDraft({ ...draft, place: chosen, newPlace: chosen });
          setPicker(null);
        }}
      />
      <SongPicker
        visible={picker === 'song'}
        onClose={() => setPicker(null)}
        onSelect={(chosen) => {
          if (draft) setDraft({ ...draft, song: chosen, newSong: chosen });
          setPicker(null);
        }}
      />
      <TagFoodiesSheet
        open={picker === 'tags'}
        selected={draft?.tags ?? []}
        onClose={() => setPicker(null)}
        onDone={(picked) => {
          if (draft) setDraft({ ...draft, tags: picked, newTags: picked });
          setPicker(null);
        }}
      />
    </Sheet>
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
    height: 52,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  label: {
    ...type.body,
    fontSize: 16,
    color: c.text,
    flex: 1,
  },
  danger: {
    color: c.danger,
  },
  form: {
    marginTop: space.lg,
    gap: space.sm,
  },
  save: {
    marginTop: space.lg,
  },
  error: {
    ...type.meta,
    color: c.danger,
    textAlign: 'center',
    marginTop: space.md,
  },
}));
