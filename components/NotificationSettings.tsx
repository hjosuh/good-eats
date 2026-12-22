import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import { Toggle } from '@/components/ui/Toggle';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii, space, type } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import {
  DEFAULT_PREFS,
  NOTIFICATION_KINDS,
  prefsSummary,
  type NotificationKind,
  type NotificationPrefs,
} from '@/lib/notificationPrefs';
import {
  canPromptForPush,
  loadNotificationPrefs,
  registerForPush,
  saveNotificationPref,
  type PushStatus,
} from '@/lib/push';

/** The "push alerts" settings row and the sheet where each kind of notification is switched on or off. */
export function NotificationSettings() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const userId = user?.id;
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [push, setPush] = useState<PushStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  // What the server last confirmed, so a failed save can put a switch back where it really is.
  const confirmed = useRef<NotificationPrefs>(DEFAULT_PREFS);
  const newest = useRef<Record<NotificationKind, number>>({
    posts: 0,
    nudges: 0,
    responses: 0,
    recs: 0,
    circle: 0,
    plans: 0,
    reviews: 0,
    digest: 0,
  });
  // Saves run one at a time, so quick taps on a switch can't land out of order.
  const queue = useRef<Promise<void>>(Promise.resolve());

  const load = useCallback(async () => {
    if (!userId) return;
    setLoadFailed(false);
    try {
      const loaded = await loadNotificationPrefs(userId);
      confirmed.current = loaded;
      setPrefs(loaded);
    } catch {
      setLoadFailed(true);
    }
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  // Coming back from the system settings is how permission usually changes, so look again then.
  useEffect(() => {
    registerForPush(false).then(setPush);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') registerForPush(false).then(setPush);
    });
    return () => sub.remove();
  }, []);

  function toggle(kind: NotificationKind, enabled: boolean) {
    if (!userId) return;
    const ticket = ++newest.current[kind];
    setError(null);
    setPrefs((current) => (current ? { ...current, [kind]: enabled } : current));
    queue.current = queue.current.then(async () => {
      try {
        await saveNotificationPref(userId, kind, enabled);
        confirmed.current = { ...confirmed.current, [kind]: enabled };
      } catch (err) {
        // A newer tap on this switch is queued behind this one and decides where it ends up.
        if (newest.current[kind] !== ticket) return;
        buzz.error();
        setPrefs((current) => (current ? { ...current, [kind]: confirmed.current[kind] } : current));
        setError(errorText(err, 'could not save that. try again.'));
      }
    });
  }

  async function enablePush() {
    buzz.tick();
    const canPrompt = await canPromptForPush();
    const status = await registerForPush(true);
    setPush(status);
    if (status === 'denied' && !canPrompt) Linking.openSettings().catch(() => {});
  }

  const value = push === 'denied' ? 'off' : prefs ? prefsSummary(prefs) : loadFailed ? 'tap to retry' : '';

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`push alerts${value ? `, ${value}` : ''}`}
        onPress={() => {
          buzz.tick();
          if (!prefs) load();
          setOpen(true);
        }}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <Text style={styles.rowLabel}>push alerts</Text>
        <View style={styles.rowEnd}>
          <Text style={styles.rowValue}>{value}</Text>
          <Icon ios="chevron.right" md="chevron_right" color={colors.textFaint} size={13} />
        </View>
      </Pressable>

      <Sheet open={open} onClose={() => setOpen(false)}>
        <Text style={styles.title}>push alerts</Text>
        <Text style={styles.subtitle}>pick what you want to hear about.</Text>

        {push === 'denied' ? (
          <View style={styles.banner}>
            <Icon ios="bell.slash.fill" md="notifications_off" color={colors.danger} size={18} />
            <Text style={styles.bannerText}>notifications are off for good eats on this phone.</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="turn on notifications" hitSlop={8} onPress={enablePush}>
              <Text style={styles.link}>turn on</Text>
            </Pressable>
          </View>
        ) : null}

        {prefs ? (
          <View style={styles.list}>
            {NOTIFICATION_KINDS.map(({ kind, label, detail }, index) => (
              <View key={kind} style={[styles.item, index > 0 && styles.divider]}>
                <View style={styles.itemText}>
                  <Text style={styles.itemLabel}>{label}</Text>
                  <Text style={styles.itemDetail}>{detail}</Text>
                </View>
                <Toggle label={label} value={prefs[kind]} onValueChange={(next) => toggle(kind, next)} />
              </View>
            ))}
          </View>
        ) : loadFailed ? (
          <View style={styles.center}>
            <Text accessibilityRole="alert" style={styles.error}>
              could not load your notification settings.
            </Text>
            <Button label="try again" size="sm" variant="secondary" onPress={load} />
          </View>
        ) : (
          <View style={styles.center}>
            <ActivityIndicator color={colors.textFaint} />
          </View>
        )}

        {push === 'unavailable' ? (
          <Text style={styles.note}>
            push isn't available on this device right now. your choices still apply to your other devices.
          </Text>
        ) : null}
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}

        <Button label="done" onPress={() => setOpen(false)} style={styles.done} />
      </Sheet>
    </>
  );
}

const useStyles = makeStyles((c) => ({
  row: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.lg,
  },
  pressed: {
    opacity: 0.55,
  },
  rowLabel: {
    fontFamily: fonts.medium,
    fontSize: 16,
    letterSpacing: -0.2,
    color: c.text,
  },
  rowEnd: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  rowValue: {
    flexShrink: 1,
    fontFamily: fonts.regular,
    fontSize: 15.5,
    color: c.textMuted,
  },
  title: {
    ...type.title,
    color: c.text,
  },
  subtitle: {
    ...type.body,
    color: c.textMuted,
    marginTop: space.xs,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginTop: space.lg,
    padding: space.md,
    borderRadius: radii.md,
    backgroundColor: c.dangerSoft,
  },
  bannerText: {
    ...type.meta,
    flex: 1,
    color: c.text,
  },
  link: {
    fontFamily: fonts.semibold,
    fontSize: 15.5,
    color: c.accent,
  },
  list: {
    marginTop: space.md,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.lg,
    paddingVertical: space.md,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  itemText: {
    flex: 1,
    gap: 2,
  },
  itemLabel: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    letterSpacing: -0.2,
    color: c.text,
  },
  itemDetail: {
    ...type.meta,
    fontFamily: fonts.regular,
    color: c.textMuted,
  },
  center: {
    minHeight: 120,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
  },
  note: {
    ...type.meta,
    color: c.textMuted,
    marginTop: space.sm,
  },
  error: {
    ...type.meta,
    color: c.danger,
    marginTop: space.sm,
  },
  done: {
    marginTop: space.lg,
  },
}));
