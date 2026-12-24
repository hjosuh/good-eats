import { View } from 'react-native';
import { router } from 'expo-router';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { buzz } from '@/lib/haptics';

/** Your profile photo with a badge. Tapping it opens the photo screen (app/profile-photo). */
export function ProfilePhoto({ name, size = 62 }: { name: string; size?: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const path = useAuth().profile?.avatar_url ?? null;
  const badge = Math.round(size * 0.36);

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={path ? 'change profile photo' : 'add profile photo'}
      pressedScale={0.94}
      onPress={() => {
        buzz.tick();
        router.push('/profile-photo');
      }}
      style={{ width: size, height: size }}
    >
      <Avatar name={name} path={path} size={size} />
      <View style={[styles.badge, { width: badge, height: badge, borderRadius: badge / 2 }]}>
        <Icon ios={path ? 'pencil' : 'plus'} md={path ? 'edit' : 'add'} color={colors.onAccent} size={badge * 0.5} />
      </View>
    </PressableScale>
  );
}

const useStyles = makeStyles((c) => ({
  badge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    backgroundColor: c.accent,
    borderWidth: 2,
    borderColor: c.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
