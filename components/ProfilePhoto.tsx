import { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Sheet } from '@/components/ui/Sheet';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { space, type } from '@/constants/theme';
import { clearAvatar, setAvatar } from '@/lib/avatars';
import { buzz } from '@/lib/haptics';
import { errorText } from '@/lib/copy';

type Action = 'camera' | 'library' | 'remove';

const PICKER: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  allowsEditing: true,
  aspect: [1, 1],
  quality: 1,
};

async function pickPhoto(action: 'camera' | 'library') {
  if (action === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new Error('camera access is off. turn it on in settings to take a profile photo.');
  }
  const result = await (action === 'camera'
    ? ImagePicker.launchCameraAsync({ ...PICKER, cameraType: ImagePicker.CameraType.front })
    : ImagePicker.launchImageLibraryAsync(PICKER));
  return result.canceled ? null : result.assets?.[0]?.uri ?? null;
}

/** Tappable profile photo that opens take / choose / remove options. */
export function ProfilePhoto({
  name,
  size = 62,
  onError,
}: {
  name: string;
  size?: number;
  onError: (message: string | null) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user, profile, refreshProfile } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef<Action | null>(null);
  const path = profile?.avatar_url ?? null;

  function choose(action: Action) {
    buzz.tick();
    pending.current = action;
    setOpen(false);
  }

  async function run() {
    const action = pending.current;
    pending.current = null;
    if (!action || !user) return;
    onError(null);
    try {
      if (action === 'remove') {
        if (!path) return;
        setBusy(true);
        await clearAvatar(user.id, path);
      } else {
        const uri = await pickPhoto(action);
        if (!uri) return;
        setBusy(true);
        await setAvatar(user.id, uri, path);
      }
      await refreshProfile();
      buzz.success();
    } catch (err) {
      buzz.error();
      onError(errorText(err, 'could not update your profile photo.'));
    } finally {
      setBusy(false);
    }
  }

  const badge = Math.round(size * 0.36);
  const options: { action: Action; label: string; ios: SFSymbol; md: AndroidSymbol; danger?: boolean }[] = [
    { action: 'camera', label: 'take a photo', ios: 'camera', md: 'photo_camera' },
    { action: 'library', label: 'choose from library', ios: 'photo.on.rectangle', md: 'photo_library' },
  ];
  if (path) options.push({ action: 'remove', label: 'remove photo', ios: 'trash', md: 'delete', danger: true });

  return (
    <>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={path ? 'change profile photo' : 'add profile photo'}
        accessibilityState={{ busy, disabled: busy }}
        disabled={busy}
        pressedScale={0.94}
        onPress={() => {
          buzz.tick();
          onError(null);
          setOpen(true);
        }}
        style={{ width: size, height: size }}
      >
        <Avatar name={name} path={path} size={size} />
        {busy ? (
          <View style={[styles.busy, { borderRadius: size / 2 }]}>
            <ActivityIndicator color="#fff" />
          </View>
        ) : null}
        <View style={[styles.badge, { width: badge, height: badge, borderRadius: badge / 2 }]}>
          <Icon ios={path ? 'pencil' : 'plus'} md={path ? 'edit' : 'add'} color={colors.onAccent} size={badge * 0.5} />
        </View>
      </PressableScale>

      <Sheet open={open} onClose={() => setOpen(false)} onClosed={run}>
        <Text style={styles.title}>profile photo</Text>
        <Text style={styles.sub}>your circle sees it on your plates, comments, and reactions.</Text>
        <View style={styles.list}>
          {options.map((o, i) => (
            <PressableScale
              key={o.action}
              accessibilityRole="button"
              accessibilityLabel={o.label}
              pressedScale={0.985}
              onPress={() => choose(o.action)}
              style={[styles.row, i > 0 && styles.divider]}
            >
              <Icon ios={o.ios} md={o.md} color={o.danger ? colors.danger : colors.text} size={20} />
              <Text style={[styles.label, o.danger && { color: colors.danger }]}>{o.label}</Text>
            </PressableScale>
          ))}
        </View>
      </Sheet>
    </>
  );
}

const useStyles = makeStyles((c) => ({
  busy: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    backgroundColor: c.accent,
    borderWidth: 2,
    borderColor: c.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...type.title,
    color: c.text,
  },
  sub: {
    ...type.meta,
    color: c.textMuted,
    marginTop: 2,
  },
  list: {
    marginTop: space.lg,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    height: 56,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  label: {
    ...type.body,
    fontSize: 16,
    color: c.text,
    flex: 1,
  },
}));
