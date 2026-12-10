import { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { ErrorLine } from '@/components/recs/kit';
import { VISIBILITY } from '@/components/recs/AddToListSheet';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii, space, type } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import { createList, updateList, type ListVisibility, type PlaceList } from '@/lib/recs';

const TITLE_MAX = 60;
const NOTE_MAX = 280;

/** Make a new list, or rename and re-share one you own. Want to try only changes who can see it. */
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
  const want = list?.kind === 'want';
  const [emoji, setEmoji] = useState('');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [visibility, setVisibility] = useState<ListVisibility>('foodies');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setEmoji(list?.emoji ?? '');
    setTitle(list?.title ?? '');
    setNote(list?.description ?? '');
    setVisibility(list?.visibility ?? 'foodies');
    setError(null);
  }, [open, list]);

  async function save() {
    const clean = title.trim();
    if ((!clean && !want) || saving) return;
    setSaving(true);
    setError(null);
    const fields = {
      emoji: [...emoji.trim()].slice(0, 2).join('') || null,
      description: note.trim() || null,
      visibility,
    };
    try {
      if (list) {
        const patch = want ? { visibility } : { ...fields, title: clean };
        await updateList(list.id, patch);
        onSaved({ ...list, ...patch, featured: visibility === 'public' ? list.featured : false });
      } else {
        onSaved(await createList({ ...fields, title: clean }));
      }
      buzz.success();
      onClose();
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not save that list.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose}>
      <Text style={styles.title}>{list ? 'edit list' : 'new list'}</Text>
      <View style={styles.form}>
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
      </View>
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  title: {
    ...type.title,
    color: c.text,
  },
  form: {
    marginTop: space.lg,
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
