import { useEffect, useState, type ReactNode } from 'react';
import { TextInput, type TextInputProps } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii } from '@/constants/theme';

type Props = TextInputProps & {
  leading?: ReactNode;
  /** `raised` for fields on a sheet, which already sits on the surface color. */
  tone?: 'canvas' | 'raised';
};

/** A borderless field on a soft fill; on the canvas it brightens a step while focused. */
export function TextField({ leading, tone = 'canvas', style, onFocus, onBlur, ...rest }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const focus = useSharedValue(0);
  const dark = colors.scheme === 'dark';
  // Light mode's card barely shows on white, so fields start on the fill there and deepen a step when focused.
  const idle = tone === 'raised' || !dark ? colors.fill : colors.card;
  const active = dark ? (tone === 'raised' ? '#252B2D' : colors.fill) : '#EAEAE5';

  useEffect(() => {
    focus.value = withTiming(focused ? 1 : 0, { duration: 180 });
  }, [focused, focus]);

  const fill = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(focus.value, [0, 1], [idle, active]),
  }));

  return (
    <Animated.View style={[styles.field, fill]}>
      {leading}
      <TextInput
        placeholderTextColor={colors.textFaint}
        selectionColor={colors.accent}
        cursorColor={colors.accent}
        autoCapitalize="none"
        style={[styles.input, style]}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        {...rest}
      />
    </Animated.View>
  );
}

const useStyles = makeStyles((c) => ({
  field: {
    height: 48,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: {
    flex: 1,
    height: 46,
    color: c.text,
    fontFamily: fonts.medium,
    fontSize: 16,
  },
}));
