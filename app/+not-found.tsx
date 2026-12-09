import { Link, Stack } from 'expo-router';
import { Text, View } from 'react-native';
import { makeStyles } from '@/contexts/ThemeContext';
import { space, type } from '@/constants/theme';

export default function NotFoundScreen() {
  const styles = useStyles();
  return (
    <>
      <Stack.Screen options={{ title: 'oops' }} />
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
    padding: space.xl,
    backgroundColor: c.bg,
    gap: space.lg,
  },
  title: {
    ...type.title,
    color: c.text,
  },
  link: {
    ...type.name,
    color: c.accent,
    paddingVertical: space.sm,
  },
}));
