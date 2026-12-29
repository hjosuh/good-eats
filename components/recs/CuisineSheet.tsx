import { ScrollView, Text, View } from 'react-native';
import { Chip } from '@/components/recs/kit';
import { Sheet } from '@/components/ui/Sheet';
import { makeStyles } from '@/contexts/ThemeContext';
import { space, type } from '@/constants/theme';
import { CUISINE_GROUPS } from '@/lib/scores';

/** Every cuisine to pick from, in groups. `none` is the chip that picks no cuisine, `other` adds a catch-all. */
export function CuisineSheet({
  open,
  value,
  none,
  other,
  onClose,
  onPick,
}: {
  open: boolean;
  value: string | null | undefined;
  none: string;
  other?: boolean;
  onClose: () => void;
  onPick: (cuisine: string | null) => void;
}) {
  const styles = useStyles();
  return (
    <Sheet open={open} onClose={onClose}>
      <Text style={styles.title}>cuisine</Text>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.chips}>
          <Chip label={none} active={!value} onPress={() => onPick(null)} />
          {other ? <Chip label="other" active={value === 'other'} onPress={() => onPick('other')} /> : null}
        </View>
        {CUISINE_GROUPS.map((group) => (
          <View key={group.title} style={styles.group}>
            <Text style={styles.label}>{group.title}</Text>
            <View style={styles.chips}>
              {group.cuisines.map((c) => (
                <Chip key={c} label={c} active={value === c} onPress={() => onPick(c)} />
              ))}
            </View>
          </View>
        ))}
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
    flexGrow: 0,
    flexShrink: 1,
    marginTop: space.md,
  },
  content: {
    gap: space.lg,
    paddingBottom: space.sm,
  },
  group: {
    gap: space.sm,
  },
  label: {
    ...type.label,
    color: c.textMuted,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
}));
