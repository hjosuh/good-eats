import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { makeStyles } from '@/contexts/ThemeContext';
import { space } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { addPlusOne, PLUS_ONE_MAX_LETTERS, PLUS_ONES_MAX } from '@/lib/together';

/** Types in one plus one at a time. Gone once the list is full. */
export function PlusOneField({
  names,
  typed,
  onChangeNames,
  onChangeTyped,
}: {
  names: string[];
  typed: string;
  onChangeNames: (names: string[]) => void;
  onChangeTyped: (typed: string) => void;
}) {
  const styles = useStyles();
  if (names.length >= PLUS_ONES_MAX) return null;

  function add() {
    const next = addPlusOne(names, typed);
    if (next !== names) buzz.tick();
    onChangeNames(next);
    onChangeTyped('');
  }

  return (
    <View style={styles.row}>
      <View style={styles.field}>
        <TextField
          tone="raised"
          value={typed}
          onChangeText={onChangeTyped}
          placeholder="add a plus one"
          accessibilityLabel="plus one’s name"
          maxLength={PLUS_ONE_MAX_LETTERS}
          autoCorrect={false}
          returnKeyType="done"
          submitBehavior="submit"
          onSubmitEditing={add}
        />
      </View>
      <Button label="add" size="sm" variant="secondary" disabled={!typed.trim()} onPress={add} />
    </View>
  );
}

const useStyles = makeStyles(() => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.md,
  },
  field: {
    flex: 1,
  },
}));
