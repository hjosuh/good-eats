import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { TagFoodiesSheet } from '@/components/TagFoodiesSheet';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { space, type } from '@/constants/theme';
import type { MiniProfile } from '@/lib/recs';
import { GROUP_MAX_FOODIES } from '@/lib/together';

/** A row of picked foodies with a button that opens the foodie sheet. */
export function FoodiePicker({
  picked,
  onChange,
  title,
  subtitle,
}: {
  picked: MiniProfile[];
  onChange: (picked: MiniProfile[]) => void;
  title: string;
  subtitle: string;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);

  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="pick foodies"
          onPress={() => setOpen(true)}
          style={styles.person}
        >
          <View style={styles.add}>
            <Icon ios="plus" md="add" size={18} color={colors.accent} />
          </View>
          <Text style={styles.name}>{picked.length ? 'edit' : 'add'}</Text>
        </PressableScale>
        {picked.map((p) => {
          const name = (p.display_name || p.username).toLowerCase();
          return (
            <View key={p.id} style={styles.person}>
              <Avatar name={name} path={p.avatar_url} size={44} />
              <Text style={styles.name} numberOfLines={1}>
                {name}
              </Text>
            </View>
          );
        })}
      </ScrollView>
      <TagFoodiesSheet
        open={open}
        selected={picked}
        title={title}
        subtitle={subtitle}
        max={GROUP_MAX_FOODIES}
        onClose={() => setOpen(false)}
        onDone={(next) => {
          onChange(next);
          setOpen(false);
        }}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: {
    gap: space.md,
    paddingVertical: space.xs,
  },
  person: {
    width: 60,
    alignItems: 'center',
    gap: space.xs,
  },
  add: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.fill,
  },
  name: {
    ...type.meta,
    fontSize: 12,
    color: c.textMuted,
  },
}));
