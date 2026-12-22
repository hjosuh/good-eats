import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Sheet } from '@/components/ui/Sheet';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { myFoodies, type MiniProfile } from '@/lib/recs';

export const MAX_TAGS = 10;

/** Picks the foodies you ate with. They see the plate (even before posting that day) and get a push. */
export function TagFoodiesSheet({
  open,
  selected,
  onClose,
  onDone,
  title = 'who did you eat with?',
  subtitle = 'they’ll see this plate on their calendar and get a heads-up.',
  max = MAX_TAGS,
  exclude,
}: {
  open: boolean;
  selected: MiniProfile[];
  onClose: () => void;
  onDone: (picked: MiniProfile[]) => void;
  title?: string;
  subtitle?: string;
  max?: number;
  /** Foodies to leave out, such as people already in a plan. */
  exclude?: string[];
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const [foodies, setFoodies] = useState<MiniProfile[] | null>(null);
  const [picked, setPicked] = useState<MiniProfile[]>(selected);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPicked(selected);
    if (!user || foodies) return;
    myFoodies(user.id).then(setFoodies, () => {
      setFoodies([]);
      setError('could not load your foodies.');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset the picks each time the sheet opens
  }, [open]);

  function toggle(person: MiniProfile) {
    buzz.tick();
    setPicked((current) =>
      current.some((p) => p.id === person.id)
        ? current.filter((p) => p.id !== person.id)
        : current.length >= max
          ? current
          : [...current, person]
    );
  }

  const shown = exclude?.length ? foodies?.filter((f) => !exclude.includes(f.id)) ?? null : foodies;

  return (
    <Sheet open={open} onClose={onClose}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.sub}>{subtitle}</Text>
      {foodies === null ? (
        <Skeleton style={styles.list}>
          {[120, 96, 140].map((w, i) => (
            <View key={i} style={[styles.row, i > 0 && styles.divider]}>
              <Bone w={36} h={36} r={18} />
              <Bone w={w} h={13} />
            </View>
          ))}
        </Skeleton>
      ) : !shown || shown.length === 0 ? (
        <Text style={styles.sub}>
          {error ?? (foodies.length ? 'everyone’s already in.' : 'add foodies on the circle tab first.')}
        </Text>
      ) : (
        <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
          {shown.map((person, i) => {
            const name = (person.display_name || person.username).toLowerCase();
            const on = picked.some((p) => p.id === person.id);
            return (
              <PressableScale
                key={person.id}
                accessibilityRole="checkbox"
                accessibilityLabel={name}
                accessibilityState={{ checked: on }}
                pressedScale={0.985}
                onPress={() => toggle(person)}
                style={[styles.row, i > 0 && styles.divider]}
              >
                <Avatar name={name} path={person.avatar_url} size={36} />
                <Text style={styles.name} numberOfLines={1}>
                  {name}
                </Text>
                <View style={[styles.check, on && styles.checkOn]}>
                  {on ? <Icon ios="checkmark" md="check" size={13} color={colors.onAccent} /> : null}
                </View>
              </PressableScale>
            );
          })}
        </ScrollView>
      )}
      <Button
        label={picked.length ? `done · ${picked.length}` : 'done'}
        style={styles.done}
        onPress={() => {
          buzz.tick();
          onDone(picked);
        }}
      />
    </Sheet>
  );
}

/** "maya", "maya & ben", "maya, ben & 2 more". */
export function withNames(names: string[]) {
  const clean = names.map((n) => n.toLowerCase());
  if (clean.length <= 2) return clean.join(' & ');
  return `${clean[0]}, ${clean[1]} & ${clean.length - 2} more`;
}

const useStyles = makeStyles((c) => ({
  title: {
    ...type.title,
    color: c.text,
  },
  sub: {
    ...type.meta,
    color: c.textMuted,
    marginTop: space.xs,
  },
  list: {
    marginTop: space.md,
    maxHeight: 360,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 54,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  name: {
    ...type.name,
    color: c.text,
    flex: 1,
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
  done: {
    marginTop: space.lg,
  },
}));
