import { useState, type ReactNode } from 'react';
import { Text, TextInput, View, type TextInputProps } from 'react-native';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii } from '@/constants/theme';

type Props = TextInputProps & {
  label?: string;
  hint?: string;
  leading?: ReactNode;
};

export function TextField({ label, hint, leading, style, onFocus, onBlur, ...rest }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.wrap}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={[styles.field, focused && styles.fieldFocused]}>
        {leading}
        <TextInput
          placeholderTextColor={colors.textFaint}
          selectionColor={colors.accent}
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
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: {
    gap: 8,
  },
  label: {
    fontFamily: fonts.semibold,
    color: c.textMuted,
    fontSize: 13,
  },
  field: {
    minHeight: 54,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: 'transparent',
    backgroundColor: c.surfaceAlt,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  fieldFocused: {
    borderColor: c.accent,
    backgroundColor: c.surface,
  },
  input: {
    flex: 1,
    minHeight: 50,
    color: c.text,
    fontFamily: fonts.medium,
    fontSize: 16,
  },
  hint: {
    fontFamily: fonts.regular,
    color: c.textFaint,
    fontSize: 12,
  },
}));
