import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '@/constants/theme';

export function BrandMark({ size = 'hero' }: { size?: 'hero' | 'nav' | 'compact' }) {
  const titleSize = size === 'hero' ? 56 : size === 'nav' ? 28 : 22;
  return (
    <View style={styles.wrap}>
      <Text style={[styles.wordmark, { fontSize: titleSize, lineHeight: titleSize * 1.05 }]}>
        Good Eats
      </Text>
      {size === 'hero' ? (
        <Text style={styles.tagline}>One window. One meal. Real friends.</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  wordmark: {
    fontFamily: fonts.display,
    color: colors.cream,
    letterSpacing: -1.2,
  },
  tagline: {
    fontFamily: fonts.bodyMedium,
    color: colors.creamMuted,
    fontSize: 16,
    maxWidth: 280,
  },
});
