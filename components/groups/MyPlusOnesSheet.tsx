import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { PlusOneField } from '@/components/groups/PlusOneField';
import { PlusOnes } from '@/components/groups/PlusOnes';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { makeStyles } from '@/contexts/ThemeContext';
import { space, type } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import type { PlanMember } from '@/lib/groups';
import { buzz } from '@/lib/haptics';
import { addPlusOne } from '@/lib/together';

const ROW = 54;
const FACE = 36;

/** Names who you brought to a plan someone else made. */
export function MyPlusOnesSheet({
  open,
  you,
  onClose,
  onSave,
}: {
  open: boolean;
  you: PlanMember;
  onClose: () => void;
  onSave: (names: string[]) => Promise<void>;
}) {
  const styles = useStyles();
  const [names, setNames] = useState<string[]>([]);
  const [typed, setTyped] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setNames(you.plus_ones);
    setTyped('');
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- start over each time the sheet opens
  }, [open]);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      // A name still in the field counts, even without tapping add.
      await onSave(addPlusOne(names, typed));
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not save your plus ones.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose}>
      <Text style={styles.title}>who’d you bring?</Text>
      <Text style={styles.sub}>for people who aren’t in the plan. everyone in it can see them.</Text>
      <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
        <View style={styles.row}>
          <Avatar name={you.display_name || you.username} path={you.avatar_url} size={FACE} />
          <Text style={styles.name}>you</Text>
        </View>
        <PlusOnes
          names={names}
          broughtBy="you"
          face={FACE}
          above={(ROW - FACE) / 2}
          onRemove={(name) => setNames(names.filter((n) => n !== name))}
        />
      </ScrollView>
      <PlusOneField names={names} typed={typed} onChangeNames={setNames} onChangeTyped={setTyped} />
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Button label="save" loading={saving} style={styles.done} onPress={save} />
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
  name: {
    ...type.name,
    color: c.text,
    flex: 1,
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
