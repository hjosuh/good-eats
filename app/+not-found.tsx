import { Link, Stack } from 'expo-router';
import { Text, View } from 'react-native';
import { makeStyles } from '@/contexts/ThemeContext';
import { spacing, type } from '@/constants/theme';

export default function NotFoundScreen() {
  const styles = useStyles();
  return (
    <>
      <Stack.Screen options={{ title: 'Oops' }} />
      <View style={styles.container}>
        <Text style={styles.title}>this plate is empty.</Text>
        <Link href="/" style={styles.link}>
          back to good eats
        </Link>
      </View>
    </>
  );
}

const useStyles = makeStyles((c) => ({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: c.bg,
    gap: spacing.md,
  },
  title: {
    ...type.title,
    color: c.text,
  },
  link: {
    ...type.heading,
    color: c.accent,
    paddingVertical: spacing.sm,
  },
}));
