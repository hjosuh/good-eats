import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { space, type } from '@/constants/theme';

/**
 * The Eats tab never selects: both tab bars intercept the press and open /capture.
 * This only shows if the route is reached directly (deep link or web URL). It does not
 * auto-open the camera, because tabs can mount eagerly and closing capture would loop.
 */
export default function EatsScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Screen tabbed contentStyle={styles.content}>
      <View style={styles.badge}>
        <Icon ios="camera.fill" md="photo_camera" color={colors.onAccent} size={26} />
      </View>
      <Text style={styles.title}>what are you eating?</Text>
      <Text style={styles.body}>snap your plate and a quick selfie to share it with your circle.</Text>
      <Button label="open camera" onPress={() => router.push('/capture')} style={styles.button} />
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  badge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.md,
  },
  title: {
    ...type.title,
    color: c.text,
    textAlign: 'center',
  },
  body: {
    ...type.body,
    color: c.textMuted,
    textAlign: 'center',
    maxWidth: 280,
  },
  button: {
    marginTop: space.lg,
    alignSelf: 'stretch',
  },
}));
