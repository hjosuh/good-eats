import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { NudgeSheet } from '@/components/NudgeSheet';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii, spacing, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { timeAgo } from '@/lib/meals';
import { supabase } from '@/lib/supabase';
import { NUDGES, type Friendship, type NudgeKind, type Profile } from '@/lib/types';

type Row = Friendship & { other?: Profile | null };
type ReceivedNudge = { id: string; kind: NudgeKind; created_at: string; sender: Profile | null };

export default function CircleScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Profile[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [nudges, setNudges] = useState<ReceivedNudge[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [nudgeTarget, setNudgeTarget] = useState<Profile | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    const [friendships, received] = await Promise.all([
      supabase
        .from('friendships')
        .select(
          '*, requester:profiles!friendships_requester_id_fkey(*), addressee:profiles!friendships_addressee_id_fkey(*)'
        )
        .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`),
      supabase
        .from('nudges')
        .select('id, kind, created_at, sender:profiles!nudges_sender_id_fkey(*)')
        .eq('recipient_id', user.id)
        .gte('created_at', new Date(Date.now() - 24 * 3600 * 1000).toISOString())
        .order('created_at', { ascending: false })
        .limit(5),
    ]);

    if (friendships.error) {
      setMessage(friendships.error.message);
      return;
    }
    setRows(
      ((friendships.data as Friendship[]) ?? []).map((f) => ({
        ...f,
        other: f.requester_id === user.id ? f.addressee : f.requester,
      }))
    );
    setNudges((received.data as unknown as ReceivedNudge[]) ?? []);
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
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .ilike('username', `%${q}%`)
        .neq('id', user.id)
        .not('username', 'like', 'eater\\_%')
        .limit(12);
      if (error) setMessage(error.message);
      else setResults(data ?? []);
    }, 250);
    return () => clearTimeout(id);
  }, [query, user]);

  const incoming = rows.filter((r) => r.status === 'pending' && r.addressee_id === user?.id);
  const outgoing = rows.filter((r) => r.status === 'pending' && r.requester_id === user?.id);
  const friends = rows.filter((r) => r.status === 'accepted');
  const relation = (id: string) => rows.find((r) => r.other?.id === id);

  async function sendRequest(addresseeId: string) {
    if (!user) return;
    setBusyId(addresseeId);
    setMessage(null);
    try {
      const { error } = await supabase
        .from('friendships')
        .insert({ requester_id: user.id, addressee_id: addresseeId, status: 'pending' });
      if (error) throw error;
      buzz.success();
      await load();
    } catch (err) {
      buzz.error();
      setMessage(err instanceof Error ? err.message : 'Could not send request.');
    } finally {
      setBusyId(null);
    }
  }

  async function accept(id: string) {
    setBusyId(id);
    try {
      const { error } = await supabase
        .from('friendships')
        .update({ status: 'accepted', updated_at: new Date().toISOString() })
        .eq('id', id);
      if (error) throw error;
      buzz.success();
      await load();
    } catch (err) {
      buzz.error();
      setMessage(err instanceof Error ? err.message : 'Could not accept.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Screen scroll tabbed contentStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.title}>circle</Text>
        <Text style={styles.subtitle}>
          {friends.length === 0
            ? 'add friends to see what they eat'
            : `${friends.length} ${friends.length === 1 ? 'friend' : 'friends'} at your table`}
        </Text>
      </View>

      <TextField
        autoCapitalize="none"
        autoCorrect={false}
        value={query}
        onChangeText={setQuery}
        placeholder="find friends by username"
        returnKeyType="search"
        leading={<Icon ios="magnifyingglass" md="search" color={colors.textMuted} size={18} />}
      />

      {message ? <Text style={styles.message}>{message}</Text> : null}

      {results.length > 0 ? (
        <Section title="results">
          {results.map((p) => {
            const rel = relation(p.id);
            const state = rel?.status === 'accepted' ? 'friends' : rel ? 'pending' : null;
            return (
              <PersonRow key={p.id} profile={p}>
                {state ? (
                  <Text style={styles.tag}>{state}</Text>
                ) : (
                  <Button label="Add" size="sm" loading={busyId === p.id} onPress={() => sendRequest(p.id)} />
                )}
              </PersonRow>
            );
          })}
        </Section>
      ) : null}

      {nudges.length > 0 ? (
        <Section title="nudges for you">
          {nudges.map((n) => {
            const sender = n.sender?.display_name || n.sender?.username || 'someone';
            const nudge = NUDGES.find((x) => x.kind === n.kind);
            return (
              <View key={n.id} style={styles.nudgeRow}>
                <Text style={styles.nudgeEmoji}>{nudge?.emoji ?? '👉'}</Text>
                <Text style={styles.nudgeText}>
                  <Text style={styles.nudgeName}>{sender.toLowerCase()}</Text> · {nudge?.label}
                </Text>
                <Text style={styles.nudgeTime}>{timeAgo(n.created_at)}</Text>
              </View>
            );
          })}
        </Section>
      ) : null}

      {incoming.length > 0 ? (
        <Section title="wants to join your circle">
          {incoming.map((r) => (
            <PersonRow key={r.id} profile={r.other}>
              <Button label="Accept" size="sm" loading={busyId === r.id} onPress={() => accept(r.id)} />
            </PersonRow>
          ))}
        </Section>
      ) : null}

      <Section title="your circle">
        {friends.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyEmoji}>🫶</Text>
            <Text style={styles.emptyText}>search a username above to add your first friend.</Text>
          </View>
        ) : null}
        {friends.map((r) => (
          <PersonRow key={r.id} profile={r.other}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Nudge ${r.other?.username}`}
              onPress={() => {
                buzz.select();
                setNudgeTarget(r.other ?? null);
              }}
              style={({ pressed }) => [styles.nudgeBtn, pressed && styles.nudgeBtnPressed]}
            >
              <Text style={styles.nudgeBtnText}>nudge 👉</Text>
            </Pressable>
          </PersonRow>
        ))}
      </Section>

      {outgoing.length > 0 ? (
        <Section title="sent">
          {outgoing.map((r) => (
            <PersonRow key={r.id} profile={r.other}>
              <Text style={styles.tag}>pending</Text>
            </PersonRow>
          ))}
        </Section>
      ) : null}

      <NudgeSheet friend={nudgeTarget} onClose={() => setNudgeTarget(null)} />
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.list}>{children}</View>
    </View>
  );
}

function PersonRow({ profile, children }: { profile?: Profile | null; children?: React.ReactNode }) {
  const styles = useStyles();
  const name = profile?.display_name || profile?.username || 'friend';
  return (
    <View style={styles.row}>
      <Avatar name={name} seed={profile?.id} size={44} />
      <View style={styles.rowText}>
        <Text style={styles.name} numberOfLines={1}>
          {name.toLowerCase()}
        </Text>
        <Text style={styles.handle}>@{profile?.username}</Text>
      </View>
      {children}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    paddingTop: spacing.sm,
    gap: spacing.lg,
  },
  header: {
    gap: 2,
  },
  title: {
    ...type.hero,
    color: c.text,
  },
  subtitle: {
    fontFamily: fonts.medium,
    color: c.textMuted,
    fontSize: 15,
  },
  section: {
    gap: spacing.sm,
  },
  sectionTitle: {
    ...type.heading,
    color: c.text,
  },
  list: {
    backgroundColor: c.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: c.border,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
    marginBottom: -1,
  },
  rowText: {
    flex: 1,
    gap: 1,
  },
  name: {
    fontFamily: fonts.bold,
    color: c.text,
    fontSize: 16,
    letterSpacing: -0.2,
  },
  handle: {
    fontFamily: fonts.medium,
    color: c.textMuted,
    fontSize: 13,
  },
  tag: {
    fontFamily: fonts.semibold,
    color: c.textMuted,
    fontSize: 13,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: c.surfaceAlt,
    overflow: 'hidden',
  },
  nudgeBtn: {
    paddingHorizontal: 14,
    height: 36,
    borderRadius: radii.pill,
    backgroundColor: c.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nudgeBtnPressed: {
    transform: [{ scale: 0.96 }],
  },
  nudgeBtnText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: c.accent,
  },
  nudgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
    marginBottom: -1,
  },
  nudgeEmoji: {
    fontSize: 20,
  },
  nudgeText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: c.textMuted,
  },
  nudgeName: {
    fontFamily: fonts.bold,
    color: c.text,
  },
  nudgeTime: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.textFaint,
  },
  empty: {
    alignItems: 'center',
    gap: 6,
    padding: spacing.lg,
  },
  emptyEmoji: {
    fontSize: 28,
  },
  emptyText: {
    fontFamily: fonts.medium,
    color: c.textMuted,
    fontSize: 14,
    textAlign: 'center',
  },
  message: {
    fontFamily: fonts.medium,
    color: c.danger,
  },
}));
