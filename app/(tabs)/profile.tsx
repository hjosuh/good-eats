import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import { Avatar } from '@/components/ui/Avatar';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme, type ThemePreference } from '@/contexts/ThemeContext';
import { fonts, gutter, imageFade, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { signPaths } from '@/lib/photos';
import { registerForPush, type PushStatus } from '@/lib/push';
import { supabase } from '@/lib/supabase';

const APPEARANCE: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

type Thumb = { id: string; url: string | null };

export default function ProfileScreen() {
  const styles = useStyles();
  const { colors, preference, setPreference } = useTheme();
  const { profile, refreshProfile, signOut, user } = useAuth();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [thumbs, setThumbs] = useState<Thumb[]>([]);
  const [total, setTotal] = useState(0);
  const [friendCount, setFriendCount] = useState(0);
  const [push, setPush] = useState<PushStatus | null>(null);
  const tile = (useWindowDimensions().width - 4) / 3;

  useEffect(() => setName(profile?.display_name ?? ''), [profile?.display_name]);
  useEffect(() => {
    if (Platform.OS !== 'web') registerForPush(false).then(setPush);
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      (async () => {
        const [posts, friends] = await Promise.all([
          supabase
            .from('posts')
            .select('id, food_path', { count: 'exact' })
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(30),
          supabase
            .from('friendships')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'accepted')
            .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`),
        ]);
        const rows = posts.data ?? [];
        const urls = await signPaths(rows.map((p) => p.food_path));
        setThumbs(rows.map((p) => ({ id: p.id, url: urls.get(p.food_path) ?? null })));
        setTotal(posts.count ?? 0);
        setFriendCount(friends.count ?? 0);
      })();
    }, [user])
  );

  async function saveName() {
    const next = name.trim() || profile?.username || '';
    if (!user || next === (profile?.display_name ?? '')) return;
    const { error } = await supabase.from('profiles').update({ display_name: next }).eq('id', user.id);
    if (error) {
      buzz.error();
      setName(profile?.display_name ?? '');
      return;
    }
    buzz.success();
    refreshProfile();
  }

  const display = profile?.display_name || profile?.username || '';
  const pushLabel =
    push === 'enabled' ? 'On' : push === 'denied' ? 'Off' : push === 'unavailable' ? 'Unavailable' : '';

  return (
    <Screen scroll tabbed flush contentStyle={styles.content}>
      <View style={styles.header}>
        <Avatar name={display || '?'} size={60} />
        <View style={styles.headerText}>
          <Text style={styles.name} numberOfLines={1}>
            {display.toLowerCase()}
          </Text>
          <Text style={styles.meta}>
            @{profile?.username} · {total} {total === 1 ? 'meal' : 'meals'} · {friendCount}{' '}
            {friendCount === 1 ? 'friend' : 'friends'}
          </Text>
        </View>
      </View>

      {thumbs.length ? (
        <View style={styles.grid}>
          {thumbs.map((t) => (
            <Image key={t.id} source={t.url ? { uri: t.url } : null} style={[styles.thumb, { width: tile }]} transition={imageFade(150)} />
          ))}
        </View>
      ) : (
        <Text style={styles.empty}>your meals show up here</Text>
      )}

      <View style={styles.settings}>
        <Text style={styles.label}>settings</Text>
        <Row title="Appearance" first>
          <View style={styles.segment}>
            <Segmented options={APPEARANCE} value={preference} onChange={setPreference} />
          </View>
        </Row>
        <Row title="Name">
          <TextInput
            value={name}
            onChangeText={setName}
            onEndEditing={saveName}
            onSubmitEditing={saveName}
            returnKeyType="done"
            placeholder={profile?.username}
            placeholderTextColor={colors.textFaint}
            selectionColor={colors.accent}
            style={styles.nameInput}
          />
        </Row>
        {Platform.OS !== 'web' ? (
          <Row
            title="Notifications"
            onPress={push === 'denied' ? async () => setPush(await registerForPush(true)) : undefined}
          >
            <Text style={styles.value}>{pushLabel}</Text>
          </Row>
        ) : null}
        <Row
          title="Sign out"
          danger
          onPress={async () => {
            await signOut();
          }}
        />
      </View>
    </Screen>
  );
}

function Row({
  title,
  first,
  danger,
  onPress,
  children,
}: {
  title: string;
  first?: boolean;
  danger?: boolean;
  onPress?: () => void;
  children?: ReactNode;
}) {
  const styles = useStyles();
  if (!onPress) {
    return (
      <View style={[styles.row, !first && styles.divider]}>
        <Text style={[styles.rowTitle, danger && styles.danger]}>{title}</Text>
        {children}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, !first && styles.divider, pressed && styles.rowPressed]}
    >
      <Text style={[styles.rowTitle, danger && styles.danger]}>{title}</Text>
      {children}
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    paddingTop: space.lg,
    gap: space.xl,
  },
  header: {
    paddingHorizontal: gutter,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...type.title,
    color: c.text,
  },
  meta: {
    ...type.meta,
    color: c.textMuted,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 2,
  },
  thumb: {
    aspectRatio: 4 / 5,
    backgroundColor: c.fill,
  },
  empty: {
    ...type.body,
    color: c.textMuted,
    paddingHorizontal: gutter,
  },
  settings: {
    paddingHorizontal: gutter,
    gap: space.xs,
  },
  label: {
    ...type.label,
    color: c.textMuted,
  },
  row: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.lg,
  },
  rowPressed: {
    opacity: 0.6,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  rowTitle: {
    ...type.body,
    fontSize: 16,
    color: c.text,
  },
  danger: {
    color: c.danger,
  },
  value: {
    ...type.body,
    color: c.textMuted,
  },
  segment: {
    width: 210,
  },
  nameInput: {
    flex: 1,
    textAlign: 'right',
    fontFamily: fonts.medium,
    fontSize: 16,
    color: c.textMuted,
    paddingVertical: space.md,
  },
}));
