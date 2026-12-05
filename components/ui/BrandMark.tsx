import { Text, View } from 'react-native';
import { makeStyles } from '@/contexts/ThemeContext';
import { fonts } from '@/constants/theme';

export function BrandMark({ size = 'hero' }: { size?: 'hero' | 'nav' }) {
  const styles = useStyles();
  const hero = size === 'hero';
  const fontSize = hero ? 52 : 22;
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Text style={[styles.wordmark, { fontSize, lineHeight: fontSize * 1.05 }]}>good eats</Text>
        <View style={[styles.dot, { width: fontSize * 0.2, height: fontSize * 0.2 }]} />
      </View>
      {hero ? <Text style={styles.tagline}>see what your people are eating, as it happens.</Text> : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: {
    gap: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
  },
  wordmark: {
    fontFamily: fonts.heavy,
    color: c.text,
    letterSpacing: -1.6,
  },
  dot: {
    borderRadius: 99,
    backgroundColor: c.accent,
    marginBottom: 8,
  },
  tagline: {
    fontFamily: fonts.medium,
    color: c.textMuted,
    fontSize: 17,
    lineHeight: 23,
    maxWidth: 290,
  },
}));
