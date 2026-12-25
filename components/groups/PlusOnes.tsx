import { Text, View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { motion, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';

const ROW = 40;
const FACE = 26;
const LINE = 1.5;
const CURVE = 10;

/**
 * The people someone brought along, tucked under their row with an L-shaped line from their photo to each one.
 * Without a `face` to hang from they're a plain list.
 */
export function PlusOnes({
  names,
  broughtBy,
  face = 0,
  above = 0,
  onRemove,
}: {
  names: string[];
  /** Whose they are, for screen readers: "you" or a name. */
  broughtBy: string;
  /** Size of the photo in the row above. The line comes down from its middle. */
  face?: number;
  /** Space between that photo and these rows. */
  above?: number;
  /** Gives each row a remove button. */
  onRemove?: (name: string) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  if (!names.length) return null;
  const start = face / 2 - LINE / 2;
  return (
    <View>
      {names.map((name, i) => {
        // The first starts just under the photo, and each one after picks up where the last starts to turn.
        const reach = i === 0 ? above - 3 : ROW / 2 + CURVE;
        return (
          <Animated.View key={name} entering={FadeInUp.duration(motion.enter)} style={[styles.row, face > 0 && { paddingLeft: face + space.md }]}>
            {face > 0 ? (
              <View style={[styles.elbow, { left: start, width: face - start + space.xs, top: -reach, height: reach + ROW / 2 + LINE / 2 }]} />
            ) : null}
            <View
              accessible
              accessibilityLabel={`${name.toLowerCase()}, ${broughtBy === 'you' ? 'your' : `${broughtBy}’s`} plus one`}
              style={styles.person}
            >
              <Avatar name={name} size={FACE} />
              <Text style={styles.name} numberOfLines={1}>
                {name.toLowerCase()}
              </Text>
              <Text style={styles.tag}>+1</Text>
            </View>
            {onRemove ? (
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={`remove ${name}`}
                hitSlop={12}
                onPress={() => {
                  buzz.tick();
                  onRemove(name);
                }}
                style={styles.remove}
              >
                <Icon ios="xmark" md="close" size={13} color={colors.textMuted} />
              </PressableScale>
            ) : null}
          </Animated.View>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: {
    height: ROW,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  elbow: {
    position: 'absolute',
    borderLeftWidth: LINE,
    borderBottomWidth: LINE,
    borderBottomLeftRadius: CURVE,
    borderColor: c.textFaint,
  },
  person: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  name: {
    ...type.body,
    color: c.text,
    flexShrink: 1,
  },
  remove: {
    width: 24,
    alignItems: 'center',
  },
  tag: {
    ...type.meta,
    color: c.textFaint,
  },
}));
