import { Text, View } from 'react-native';
import { Image } from 'expo-image';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, imageFade, radii } from '@/constants/theme';
import { buzz } from '@/lib/haptics';

/** One optional thing to add to a plate, as a small pill: empty it names the thing, filled it shows the choice. */
export function AttachChip({
  ios,
  md,
  label,
  hint,
  value,
  artworkUrl,
  disabled,
  clearLabel,
  onPress,
  onClear,
}: {
  ios: SFSymbol;
  md: AndroidSymbol;
  label: string;
  /** What a screen reader says, e.g. "add a location". */
  hint: string;
  value?: string | null;
  artworkUrl?: string | null;
  disabled?: boolean;
  clearLabel: string;
  onPress: () => void;
  onClear: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={[styles.chip, disabled && styles.off]}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={value ? `${hint}: ${value}` : hint}
        accessibilityState={{ disabled: Boolean(disabled) }}
        pressedScale={0.95}
        hitSlop={{ top: 5, bottom: 5 }}
        disabled={disabled}
        onPress={() => {
          buzz.tick();
          onPress();
        }}
        style={[styles.main, value ? styles.mainFilled : null]}
      >
        {artworkUrl ? (
          <Image source={{ uri: artworkUrl }} style={styles.art} contentFit="cover" transition={imageFade(120)} />
        ) : (
          <Icon ios={ios} md={md} size={14} color={value ? colors.accent : colors.textMuted} />
        )}
        <Text style={[styles.text, value ? styles.textFilled : null]} numberOfLines={1}>
          {value || label}
        </Text>
      </PressableScale>
      {value ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={clearLabel}
          pressedScale={0.88}
          hitSlop={{ top: 5, bottom: 5, right: 4 }}
          disabled={disabled}
          onPress={() => {
            buzz.tick();
            onClear();
          }}
          style={styles.clear}
        >
          <Icon ios="xmark" md="close" size={11} color={colors.textMuted} />
        </PressableScale>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: '100%',
    height: 34,
    borderRadius: radii.pill,
    backgroundColor: c.fill,
  },
  off: {
    opacity: 0.6,
  },
  main: {
    flexShrink: 1,
    height: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
  },
  mainFilled: {
    paddingRight: 4,
  },
  art: {
    width: 20,
    height: 20,
    borderRadius: 4,
    backgroundColor: c.card,
  },
  text: {
    flexShrink: 1,
    fontFamily: fonts.medium,
    fontSize: 14,
    letterSpacing: -0.1,
    color: c.textMuted,
  },
  textFilled: {
    color: c.text,
  },
  clear: {
    width: 30,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
