import { Link, Stack } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, spacing } from '@/constants/theme';

export default function NotFoundScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Oops' }} />
      <View style={styles.container}>
        <Text style={styles.title}>This plate is empty.</Text>
        <Link href="/" style={styles.link}>
          <Text style={styles.linkText}>Back to Good Eats</Text>
        </Link>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: colors.charcoal,
    gap: spacing.md,
  },
  title: {
    fontFamily: fonts.displaySoft,
    fontSize: 28,
    color: colors.cream,
  },
  link: {
    paddingVertical: spacing.sm,
  },
  linkText: {
    fontFamily: fonts.bodyBold,
    color: colors.amber,
    fontSize: 16,
  },
});
