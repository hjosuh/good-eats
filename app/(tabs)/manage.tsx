import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { NudgeSheet } from '@/components/NudgeSheet';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { motion, radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { supabase } from '@/lib/supabase';
import type { Friendship, Profile } from '@/lib/types';

type Row = Friendship & { other?: Profile | null };

export default function CircleScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Profile[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nudgeTarget, setNudgeTarget] = useState<Profile | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    const { data, error: loadError } = await supabase
      .from('friendships')
      .select('*, requester:profiles!friendships_requester_id_fkey(*), addressee:profiles!friendships_addressee_id_fkey(*)')
      .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`);
    if (loadError) {
      setError(loadError.message);
      return;
    }
    setRows(
      ((data as Friendship[]) ?? []).map((f) => ({
        ...f,
        other: f.requester_id === user.id ? f.addressee : f.requester,
      }))
    );
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useEffect(() => {
    if (!user) return;
    const q = query.trim().toLowerCase().replace(/^@/, '');
    if (q.length < 2) {
      setResults([]);
      return;
    }
    const id = setTimeout(async () => {
      const { data } = await supabase
        .from('profiles')
        .select('*')
        .ilike('username', `%${q}%`)
        .neq('id', user.id)
        .not('username', 'like', 'eater\\_%')
        .limit(12);
      setResults(data ?? []);
    }, 250);
    return () => clearTimeout(id);
  }, [query, user]);

  const incoming = rows.filter((r) => r.status === 'pending' && r.addressee_id === user?.id);
  const outgoing = rows.filter((r) => r.status === 'pending' && r.requester_id === user?.id);
  const friends = rows.filter((r) => r.status === 'accepted');
  const relation = (id: string) => rows.find((r) => r.other?.id === id);
  const searching = query.trim().length >= 2;

  async function run(id: string, action: () => PromiseLike<{ error: { message: string } | null }>) {
    setBusyId(id);
    setError(null);
    const { error: actionError } = await action();
    setBusyId(null);
    if (actionError) {
      buzz.error();
      setError(actionError.message);
      return;
    }
    buzz.success();
    await load();
  }

  const add = (profile: Profile) =>
    run(profile.id, () =>
      supabase.from('friendships').insert({ requester_id: user!.id, addressee_id: profile.id, status: 'pending' })
    );

  const accept = (row: Row) =>
    run(row.id, () =>
      supabase.from('friendships').update({ status: 'accepted', updated_at: new Date().toISOString() }).eq('id', row.id)
    );

  return (
    <Screen scroll tabbed contentStyle={styles.content}>
      <Text style={styles.title}>circle</Text>

      <TextField
        autoCapitalize="none"
        autoCorrect={false}
        value={query}
        onChangeText={setQuery}
        placeholder="search usernames"
        returnKeyType="search"
        leading={<Icon ios="magnifyingglass" md="search" color={colors.textMuted} size={16} />}
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {searching ? (
        <Section label="results">
          {results.length === 0 ? <Text style={styles.muted}>no one by that name</Text> : null}
          {results.map((p, i) => {
            const rel = relation(p.id);
            return (
              <Person key={p.id} profile={p} first={i === 0}>
                {rel ? (
                  <Text style={styles.status}>{rel.status === 'accepted' ? 'friends' : 'requested'}</Text>
                ) : (
                  <Button label="Add" size="sm" variant="secondary" loading={busyId === p.id} onPress={() => add(p)} />
                )}
              </Person>
            );
          })}
        </Section>
      ) : (
        <>
          {incoming.length ? (
            <Section label="requests">
              {incoming.map((r, i) => (
                <Person key={r.id} profile={r.other} first={i === 0}>
                  <Button label="Accept" size="sm" loading={busyId === r.id} onPress={() => accept(r)} />
                </Person>
              ))}
            </Section>
          ) : null}

          <Section label={friends.length ? `friends · ${friends.length}` : 'friends'}>
            {friends.length === 0 ? <Text style={styles.muted}>search a username to add someone</Text> : null}
            {friends.map((r, i) => (
              <Person key={r.id} profile={r.other} first={i === 0}>
                <Button label="Nudge" size="sm" variant="secondary" onPress={() => setNudgeTarget(r.other ?? null)} />
              </Person>
            ))}
          </Section>

          {outgoing.length ? (
            <Section label="sent">
              {outgoing.map((r, i) => (
                <Person key={r.id} profile={r.other} first={i === 0}>
                  <Text style={styles.status}>requested</Text>
                </Person>
              ))}
            </Section>
          ) : null}
        </>
      )}

      <NudgeSheet friend={nudgeTarget} onClose={() => setNudgeTarget(null)} />
    </Screen>
  );
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    <Animated.View entering={FadeIn.duration(motion.enter)} style={styles.section}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.card}>{children}</View>
    </Animated.View>
  );
}

function Person({ profile, first, children }: { profile?: Profile | null; first?: boolean; children?: ReactNode }) {
  const styles = useStyles();
  const name = profile?.display_name || profile?.username || 'friend';
  return (
    <View style={[styles.row, !first && styles.divider]}>
      <Avatar name={name} size={40} />
      <View style={styles.rowText}>
        <Text style={styles.name} numberOfLines={1}>
          {name.toLowerCase()}
        </Text>
        <Text style={styles.handle} numberOfLines={1}>
          @{profile?.username}
        </Text>
      </View>
      {children}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    paddingTop: space.sm,
    gap: space.xl,
  },
  title: {
    ...type.display,
    color: c.text,
    paddingTop: space.xs,
  },
  section: {
    gap: space.sm,
  },
  label: {
    ...type.label,
    color: c.textMuted,
    paddingLeft: 4,
  },
  card: {
    borderRadius: radii.lg,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
    paddingHorizontal: space.lg,
  },
  row: {
    minHeight: 66,
    paddingVertical: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...type.name,
    color: c.text,
  },
  handle: {
    ...type.meta,
    color: c.textMuted,
  },
  status: {
    ...type.meta,
    color: c.textFaint,
  },
  muted: {
    ...type.body,
    color: c.textMuted,
    paddingVertical: space.lg,
  },
  error: {
    ...type.meta,
    color: c.danger,
  },
}));
