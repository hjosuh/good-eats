import type { ReactNode } from 'react';
import { ActivityIndicator, Text, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii } from '@/constants/theme';
import { withTouch } from '@/lib/haptics';

type Variant = 'primary' | 'secondary' | 'plain' | 'danger';

type Props = Omit<PressableProps, 'style'> & {
  label: string;
  variant?: Variant;
  size?: 'md' | 'sm';
  loading?: boolean;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

export function Button({ label, variant = 'primary', size = 'md', loading, disabled, icon, style, onPress, ...rest }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const color =
    variant === 'primary' ? colors.onAccent : variant === 'danger' ? colors.danger : variant === 'plain' ? colors.accent : colors.text;

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled || loading}
      onPress={onPress ? (event) => withTouch(() => onPress(event)) : undefined}
      style={[styles.base, size === 'sm' && styles.sm, styles[variant], (disabled || loading) && styles.disabled, style]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={color} />
      ) : (
        <View style={styles.inner}>
          {icon}
          <Text style={[styles.label, size === 'sm' && styles.smLabel, { color }]}>{label}</Text>
        </View>
      )}
    </PressableScale>
  );
}

const useStyles = makeStyles((c) => ({
  base: {
    height: 48,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  sm: {
    height: 34,
    paddingHorizontal: 14,
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  primary: {
    backgroundColor: c.accent,
  },
  secondary: {
    backgroundColor: c.fill,
  },
  plain: {
    backgroundColor: 'transparent',
    paddingHorizontal: 8,
  },
  danger: {
    backgroundColor: 'transparent',
  },
  disabled: {
    opacity: 0.4,
  },
  label: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    letterSpacing: -0.2,
  },
  smLabel: {
    fontSize: 14,
  },
}));
