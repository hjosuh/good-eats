import { Text } from 'react-native';
import { makeStyles } from '@/contexts/ThemeContext';
import { fonts } from '@/constants/theme';

export function BrandMark({ size = 22 }: { size?: number }) {
  const styles = useStyles();
  return (
    <Text style={[styles.mark, { fontSize: size, lineHeight: size * 1.1, letterSpacing: -size * 0.045 }]}>
      good eats<Text style={styles.dot}>.</Text>
    </Text>
  );
}

const useStyles = makeStyles((c) => ({
  mark: {
    fontFamily: fonts.heavy,
    color: c.text,
  },
  dot: {
    color: c.accent,
  },
}));
