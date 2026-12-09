import { Switch } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { buzz } from '@/lib/haptics';

export function Toggle({
  value,
  onValueChange,
  label,
  disabled,
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
  /** What a screen reader announces, e.g. "new plates". */
  label: string;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  const off = colors.scheme === 'dark' ? '#2E3638' : '#D5D9D7';

  return (
    <Switch
      value={value}
      disabled={disabled}
      accessibilityLabel={label}
      onValueChange={(next) => {
        buzz.tick();
        onValueChange(next);
      }}
      trackColor={{ false: off, true: colors.accent }}
      ios_backgroundColor={off}
      thumbColor="#FFFFFF"
    />
  );
}
