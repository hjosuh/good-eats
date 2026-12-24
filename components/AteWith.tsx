import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { Icon } from '@/components/ui/Icon';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import type { PostTag } from '@/lib/types';

/**
 * "with maya & ben" under a plate; each name opens that foodie. When you're tagged and `onRemoveSelf` is given,
 * tapping "you" offers to take you off the plate.
 */
export function AteWith({
  tags,
  onLeave,
  onRemoveSelf,
}: {
  tags?: PostTag[];
  onLeave?: (then: () => void) => void;
  onRemoveSelf?: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  if (!tags?.length) return null;
  const people = tags.map((t) => ({
    id: t.user_id,
    name: t.user_id === user?.id ? 'you' : (t.profiles?.display_name || t.profiles?.username || 'a foodie').toLowerCase(),
  }));
  return (
    <View style={styles.row} accessibilityLabel={`ate with ${people.map((p) => p.name).join(', ')}`}>
      <Icon ios="person.2" md="group" size={13} color={colors.textMuted} />
      <Text style={styles.text}>
        with{' '}
        {people.map((person, i) => (
          <Text key={person.id}>
            {i > 0 ? (i === people.length - 1 ? ' & ' : ', ') : ''}
            <Text
              style={styles.name}
              suppressHighlighting
              accessibilityRole={person.id !== user?.id || onRemoveSelf ? 'link' : undefined}
              accessibilityHint={person.id === user?.id && onRemoveSelf ? 'take yourself off this plate' : undefined}
              onPress={
                person.id === user?.id
                  ? onRemoveSelf
                  : () => {
                      buzz.tick();
                      const go = () => router.push({ pathname: '/foodie/[id]', params: { id: person.id } });
                      if (onLeave) onLeave(go);
                      else go();
                    }
              }
            >
              {person.name}
            </Text>
          </Text>
        ))}
      </Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  text: {
    ...type.meta,
    color: c.textMuted,
    flex: 1,
  },
  name: {
    ...type.meta,
    color: c.text,
  },
}));
