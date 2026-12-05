import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { useAuth } from '@/contexts/AuthContext';
import { colors, fonts, radii, spacing } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { supabase } from '@/lib/supabase';
import type { Friendship, Profile } from '@/lib/types';

type Row = Friendship & {
  other?: Profile | null;
};

export default function ManageFriendsScreen() {
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Profile[]>([]);
  const [incoming, setIncoming] = useState<Row[]>([]);
  const [friends, setFriends] = useState<Row[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from('friendships')
      .select(
        '*, requester:profiles!friendships_requester_id_fkey(*), addressee:profiles!friendships_addressee_id_fkey(*)'
      )
      .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`);

    if (error) {
      setMessage(error.message);
      return;
    }

    const rows = (data as Friendship[]) ?? [];
    const mapped: Row[] = rows.map((f) => ({
      ...f,
      other: f.requester_id === user.id ? f.addressee : f.requester,
    }));

    setIncoming(mapped.filter((r) => r.status === 'pending' && r.addressee_id === user.id));
    setFriends(mapped.filter((r) => r.status === 'accepted'));
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  async function search() {
    if (!user) return;
    const q = query.trim().toLowerCase();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .ilike('username', `%${q}%`)
      .neq('id', user.id)
      .limit(12);
    if (error) {
      setMessage(error.message);
      return;
    }
    setResults(data ?? []);
  }

  async function sendRequest(addresseeId: string) {
    if (!user) return;
    setBusyId(addresseeId);
    setMessage(null);
    try {
      const { error } = await supabase.from('friendships').insert({
        requester_id: user.id,
        addressee_id: addresseeId,
        status: 'pending',
      });
      if (error) throw error;
      buzz.success();
      setMessage('Request sent.');
      await load();
    } catch (err) {
      buzz.error();
      setMessage(err instanceof Error ? err.message : 'Could not send request.');
    } finally {
      setBusyId(null);
    }
  }

  async function respond(id: string, status: 'accepted' | 'blocked') {
    setBusyId(id);
    try {
      const { error } = await supabase
        .from('friendships')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', id);
      if (error) throw error;
      if (status === 'accepted') buzz.success();
      else buzz.soft();
      await load();
    } catch (err) {
      buzz.error();
      setMessage(err instanceof Error ? err.message : 'Could not update request.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Screen scroll contentStyle={styles.content}>
      <Text style={styles.title}>Circle</Text>
      <Text style={styles.subtitle}>Find friends by username and accept invites.</Text>

      <TextField
        label="Search username"
        autoCapitalize="none"
        autoCorrect={false}
        value={query}
        onChangeText={setQuery}
        onSubmitEditing={search}
        placeholder="ramen_runner"
      />
      <Button label="Search" onPress={search} />

      {message ? <Text style={styles.message}>{message}</Text> : null}

      {results.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Results</Text>
          {results.map((p) => (
            <View key={p.id} style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{p.display_name || p.username}</Text>
                <Text style={styles.handle}>@{p.username}</Text>
              </View>
              <Button
                label="Add"
                loading={busyId === p.id}
                onPress={() => sendRequest(p.id)}
                style={styles.smallBtn}
              />
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Requests</Text>
        {incoming.length === 0 ? <Text style={styles.empty}>No pending requests.</Text> : null}
        {incoming.map((r) => (
          <View key={r.id} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{r.other?.display_name || r.other?.username}</Text>
              <Text style={styles.handle}>@{r.other?.username}</Text>
            </View>
            <Button
              label="Accept"
              loading={busyId === r.id}
              onPress={() => respond(r.id, 'accepted')}
              style={styles.smallBtn}
            />
          </View>
        ))}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Friends</Text>
        {friends.length === 0 ? <Text style={styles.empty}>Your circle is empty.</Text> : null}
        {friends.map((r) => (
          <View key={r.id} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{r.other?.display_name || r.other?.username}</Text>
              <Text style={styles.handle}>@{r.other?.username}</Text>
            </View>
          </View>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: spacing.lg,
    gap: spacing.md,
  },
  title: {
    fontFamily: fonts.displaySoft,
    color: colors.cream,
    fontSize: 34,
  },
  subtitle: {
    fontFamily: fonts.body,
    color: colors.creamMuted,
    fontSize: 14,
    marginBottom: spacing.sm,
  },
  section: {
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  sectionTitle: {
    fontFamily: fonts.bodyBold,
    color: colors.amber,
    fontSize: 13,
    textTransform: 'uppercase',
    letterSpacing: 1.1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.charcoalElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  name: {
    fontFamily: fonts.bodyBold,
    color: colors.cream,
    fontSize: 16,
  },
  handle: {
    fontFamily: fonts.body,
    color: colors.creamMuted,
    fontSize: 13,
  },
  smallBtn: {
    minHeight: 40,
    paddingHorizontal: 14,
  },
  empty: {
    fontFamily: fonts.body,
    color: colors.creamMuted,
  },
  message: {
    fontFamily: fonts.body,
    color: colors.creamMuted,
  },
});
