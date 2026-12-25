import { Fragment, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { PlusOneField } from '@/components/groups/PlusOneField';
import { PlusOnes } from '@/components/groups/PlusOnes';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Sheet } from '@/components/ui/Sheet';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { space, type } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import type { Plan } from '@/lib/groups';
import { buzz } from '@/lib/haptics';
import { addPlusOne } from '@/lib/together';

const ROW = 54;
const FACE = 36;

/** Ends a plan: check off who came and type in anyone who isn't on the app. Also edits a plan that already ended. */
export function WhoCameSheet({
  open,
  plan,
  me,
  onClose,
  onSave,
}: {
  open: boolean;
  plan: Plan;
  me: string;
  onClose: () => void;
  onSave: (attendedIds: string[], plusOnes: string[]) => Promise<void>;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [here, setHere] = useState<string[]>([]);
  const [plusOnes, setPlusOnes] = useState<string[]>([]);
  const [typed, setTyped] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ended = !!plan.ended_at;
  // Whoever made the plan goes first, with their plus ones right under them.
  const people = [...plan.members].sort((a, b) => Number(b.id === plan.creator_id) - Number(a.id === plan.creator_id));

  useEffect(() => {
    if (!open) return;
    // Whoever said they were going is the best guess until someone says otherwise.
    setHere(plan.members.filter((m) => (ended ? m.attended : m.status === 'going')).map((m) => m.id));
    setPlusOnes(plan.members.find((m) => m.id === plan.creator_id)?.plus_ones ?? []);
    setTyped('');
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- start over each time the sheet opens
  }, [open]);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      // A name still in the field counts, even without tapping add.
      await onSave(here, addPlusOne(plusOnes, typed));
    } catch (err) {
      buzz.error();
      setError(errorText(err, ended ? 'could not save who came.' : 'could not end the plan.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose}>
      <Text style={styles.title}>who came?</Text>
      <Text style={styles.sub}>everyone in the plan can see this, and it counts in your wrapped.</Text>
      <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
        {people.map((person, i) => {
          const name = person.id === me ? 'you' : (person.display_name || person.username).toLowerCase();
          const on = here.includes(person.id);
          return (
            <Fragment key={person.id}>
              <PressableScale
                accessibilityRole="checkbox"
                accessibilityLabel={name}
                accessibilityState={{ checked: on }}
                pressedScale={0.985}
                onPress={() => {
                  buzz.tick();
                  setHere(on ? here.filter((id) => id !== person.id) : [...here, person.id]);
                }}
                style={[styles.row, i > 0 && styles.divider]}
              >
                <Avatar name={person.display_name || person.username} path={person.avatar_url} size={FACE} />
                <Text style={styles.name} numberOfLines={1}>
                  {name}
                </Text>
                <View style={[styles.check, on && styles.checkOn]}>
                  {on ? <Icon ios="checkmark" md="check" size={13} color={colors.onAccent} /> : null}
                </View>
              </PressableScale>
              {person.id === plan.creator_id ? (
                <PlusOnes
                  names={plusOnes}
                  broughtBy={name}
                  face={FACE}
                  above={(ROW - FACE) / 2}
                  onRemove={(guest) => setPlusOnes(plusOnes.filter((n) => n !== guest))}
                />
              ) : on ? (
                <PlusOnes names={person.plus_ones} broughtBy={name} face={FACE} above={(ROW - FACE) / 2} />
              ) : null}
            </Fragment>
          );
        })}
      </ScrollView>
      <PlusOneField names={plusOnes} typed={typed} onChangeNames={setPlusOnes} onChangeTyped={setTyped} />
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Button label={ended ? 'save' : 'end plan'} loading={saving} style={styles.done} onPress={save} />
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
    minHeight: ROW,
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
  error: {
    ...type.meta,
    color: c.danger,
    marginTop: space.sm,
  },
  done: {
    marginTop: space.lg,
  },
}));
