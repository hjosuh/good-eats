import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Sheet } from '@/components/ui/Sheet';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { ErrorLine } from '@/components/recs/kit';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii, space, type } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import { myFoodies, personName, sendRec, type MiniProfile } from '@/lib/recs';

const NOTE_MAX = 140;

/** Send a spot to some of your foodies, with an optional note. They get a push that opens the spot. */
export function SendRecSheet({
  open,
  placeId,
  name,
  onClose,
}: {
  open: boolean;
  placeId: string;
  name: string;
  onClose: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const [foodies, setFoodies] = useState<MiniProfile[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (!open || !user) return;
    setPicked(new Set());
    setNote('');
    setSent(false);
    setError(null);
    let live = true;
    myFoodies(user.id)
      .then((list) => live && setFoodies(list))
      .catch((err) => {
        if (!live) return;
        setFoodies([]);
        setError(errorText(err, 'could not load your foodies.'));
      });
    return () => {
      live = false;
    };
  }, [open, user]);

  useEffect(() => () => clearTimeout(closeTimer.current), []);

  function toggle(id: string) {
    buzz.tick();
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function send() {
    if (!picked.size || sending) return;
    setSending(true);
    setError(null);
    try {
      await sendRec(placeId, [...picked], note);
      buzz.success();
      setSent(true);
      closeTimer.current = setTimeout(onClose, 700);
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not send that rec.'));
    } finally {
      setSending(false);
    }
  }

  const count = picked.size;

  return (
    <Sheet open={open} onClose={onClose}>
      <Text style={styles.title}>send {name.toLowerCase()}</Text>
      <Text style={styles.sub}>pick foodies who should try it</Text>

      {foodies === null ? (
        <Skeleton style={styles.list}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.row}>
              <Bone w={36} h={36} r={18} />
              <Bone w={[120, 96, 140][i]} h={12} />
            </View>
          ))}
        </Skeleton>
      ) : foodies.length === 0 ? (
        <Text style={styles.empty}>add some foodies first, then you can send them spots.</Text>
      ) : (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
          {foodies.map((f, i) => {
            const on = picked.has(f.id);
            return (
              <PressableScale
                key={f.id}
                accessibilityRole="checkbox"
                accessibilityLabel={personName(f)}
                accessibilityState={{ checked: on }}
                pressedScale={0.985}
                onPress={() => toggle(f.id)}
                style={[styles.row, i > 0 && styles.divider]}
              >
                <Avatar name={personName(f)} path={f.avatar_url} size={36} />
                <View style={styles.rowText}>
                  <Text style={styles.name} numberOfLines={1}>
                    {personName(f)}
                  </Text>
                  <Text style={styles.handle} numberOfLines={1}>
                    @{f.username}
                  </Text>
                </View>
                <View style={[styles.check, on && styles.checkOn]}>
                  {on ? <Icon ios="checkmark" md="check" size={13} color={colors.onAccent} /> : null}
                </View>
              </PressableScale>
            );
          })}
        </ScrollView>
      )}

      {foodies?.length ? (
        <TextInput
          value={note}
          onChangeText={(t) => setNote(t.slice(0, NOTE_MAX))}
          placeholder="add a note (get the spicy miso)"
          placeholderTextColor={colors.textFaint}
          selectionColor={colors.accent}
          maxLength={NOTE_MAX}
          style={styles.note}
          returnKeyType="done"
        />
      ) : null}

      <ErrorLine text={error} />

      {foodies?.length ? (
        <Button
          label={sent ? 'sent' : count ? `send to ${count} ${count === 1 ? 'foodie' : 'foodies'}` : 'pick someone'}
          disabled={!count || sent}
          loading={sending}
          onPress={send}
          icon={sent ? <Icon ios="checkmark" md="check" size={16} color={colors.onAccent} /> : undefined}
          style={styles.send}
        />
      ) : null}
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
  scroll: {
    maxHeight: 300,
    marginTop: space.md,
  },
  list: {
    marginTop: 0,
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
  rowText: {
    flex: 1,
  },
  name: {
    ...type.name,
    color: c.text,
  },
  handle: {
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
  empty: {
    ...type.body,
    color: c.textMuted,
    marginTop: space.lg,
  },
  note: {
    marginTop: space.md,
    minHeight: 46,
    borderRadius: radii.md,
    backgroundColor: c.fill,
    paddingHorizontal: space.lg,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: c.text,
  },
  send: {
    marginTop: space.md,
  },
}));
