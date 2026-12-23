import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';

/** One line of a form: an icon, what it is, and what's been chosen. Tapping it opens the picker. */
export function FormRow({
  ios,
  md,
  label,
  value,
  placeholder,
  first,
  right,
  clearLabel,
  onPress,
  onClear,
}: {
  ios: SFSymbol;
  md: AndroidSymbol;
  label: string;
  value?: string | null;
  /** Shown faintly while there's no value, e.g. "optional". */
  placeholder?: string;
  first?: boolean;
  /** Drawn before the value, e.g. avatars. */
  right?: ReactNode;
  clearLabel?: string;
  onPress?: () => void;
  /** Swaps the chevron for a clear button while there's a value. */
  onClear?: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const clearable = Boolean(onClear && value);
  return (
    <View style={[styles.row, !first && styles.divider]}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={[label, value || placeholder].filter(Boolean).join(': ')}
        pressedScale={0.985}
        disabled={!onPress}
        onPress={() => {
          buzz.tick();
          onPress?.();
        }}
        style={styles.main}
      >
        <Icon ios={ios} md={md} size={17} color={colors.textMuted} />
        <Text style={styles.label}>{label}</Text>
        <View style={styles.value}>
          {right}
          <Text style={[styles.valueText, !value && styles.placeholder]} numberOfLines={1}>
            {value || placeholder}
          </Text>
        </View>
        {clearable || !onPress ? null : (
          <Icon ios="chevron.right" md="chevron_right" size={12} color={colors.textFaint} />
        )}
      </PressableScale>
      {clearable ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={clearLabel ?? 'clear'}
          pressedScale={0.88}
          hitSlop={12}
          onPress={() => {
            buzz.tick();
            onClear?.();
          }}
        >
          <Icon ios="xmark" md="close" size={13} color={colors.textMuted} />
        </PressableScale>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  main: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 52,
  },
  label: {
    ...type.body,
    fontSize: 16,
    color: c.text,
  },
  value: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: space.sm,
  },
  valueText: {
    ...type.body,
    flexShrink: 1,
    color: c.text,
    textAlign: 'right',
  },
  placeholder: {
    color: c.textFaint,
  },
}));
