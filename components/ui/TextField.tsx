import { useState, type ReactNode } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii } from '@/constants/theme';

type Props = TextInputProps & { leading?: ReactNode };

export function TextField({ leading, style, onFocus, onBlur, ...rest }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.field, focused && styles.focused]}>
      {leading}
      <TextInput
        placeholderTextColor={colors.textFaint}
        selectionColor={colors.accent}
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
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  field: {
    height: 48,
    borderRadius: radii.md,
    backgroundColor: c.card,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: c.hairline,
  },
  focused: {
    borderColor: c.accent,
    backgroundColor: c.surface,
  },
  input: {
    flex: 1,
    height: 46,
    color: c.text,
    fontFamily: fonts.medium,
    fontSize: 16,
  },
}));
