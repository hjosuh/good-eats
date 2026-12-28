import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { PlansSection } from '@/components/groups/PlansSection';
import { InviteFriends, canInvite } from '@/components/InviteFriends';
import { NudgeSheet } from '@/components/NudgeSheet';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { TextField } from '@/components/ui/TextField';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { motion, radii, space, type } from '@/constants/theme';
import { copyText } from '@/lib/clipboard';
import { confirmDestructive } from '@/lib/confirm';
import { errorText } from '@/lib/copy';
import { dropRequest, refreshRequests } from '@/lib/foodieRequests';
import { buzz } from '@/lib/haptics';
import { shareInvite } from '@/lib/sendInvite';
import { inviteMessage, onPendingInvite, takePendingInvite } from '@/lib/invite';
import { peopleYouMayKnow, removeFoodie, tasteMatches, type Suggestion } from '@/lib/recs';
import { mutualLabel, reviewsLabel } from '@/lib/scores';
import { searchFilter } from '@/lib/search';
import { supabase } from '@/lib/supabase';
import type { Friendship, Profile } from '@/lib/types';

type Row = Friendship & { other?: Profile | null };
type Someone = Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_url'>;

const SUGGESTIONS = 12;
const REVIEWERS_LABEL = 'people leaving reviews';

export default function CircleScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user, profile } = useAuth();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Profile[]>([]);
  const [searchedFor, setSearchedFor] = useState<string | null>(null);
  // A search that got no answer. It isn't "no one by that name", and an opened invite waits for the retry.
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchTry, setSearchTry] = useState(0);
  const [rows, setRows] = useState<Row[]>([]);
  const [loaded, setLoaded] = useState(false);
  // Stays false when the first load fails, so someone with foodies isn't told their circle is empty.
  const [circleKnown, setCircleKnown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nudgeTarget, setNudgeTarget] = useState<Profile | null>(null);
  const [matches, setMatches] = useState<Map<string, number>>(new Map());
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const loadRequest = useRef(0);
  const adding = useRef(new Set<string>());

  const load = useCallback(async () => {
    if (!user) return;
    const request = ++loadRequest.current;
    const { data, error: loadError } = await supabase
      .from('friendships')
      .select('*, requester:profiles!friendships_requester_id_fkey(*), addressee:profiles!friendships_addressee_id_fkey(*)')
      .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`);
    // A local change made while this was in flight is newer than what came back.
    if (request !== loadRequest.current) return;
    setLoaded(true);
    if (loadError) {
      setError(errorText(loadError, 'could not load your circle.'));
      return;
    }
    setCircleKnown(true);
    setError(null);
    const fresh: Row[] = ((data as Friendship[]) ?? []).map((f) => ({
      ...f,
      other: f.requester_id === user.id ? f.addressee : f.requester,
    }));
    // Keep requests that are still being sent so they don't blink out.
    setRows((current) => [
      ...fresh,
      ...current.filter(
        (r) =>
          r.id.startsWith('pending-') &&
          adding.current.has(r.addressee_id) &&
          !fresh.some((f) => f.other?.id === r.addressee_id)
      ),
    ]);
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      load();
      if (user) refreshRequests(user.id);
      tasteMatches().then(
        (rows) => setMatches(new Map(rows.map((m) => [m.user_id, Math.round(m.match)]))),
        () => undefined
      );
      // Refreshed per visit rather than after each add, so a row you just added stays put showing "requested".
      peopleYouMayKnow(SUGGESTIONS).then(setSuggestions, () => setSuggestions((s) => s ?? []));
    }, [load, user])
  );

  // An opened invite link fills in the foodie who sent it, and asks to add them: opening their link is the ask.
  const ownUsername = profile?.username;
  const [invitedBy, setInvitedBy] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      const apply = () => {
        const username = takePendingInvite();
        if (username && username !== ownUsername) {
          setQuery(username);
          setInvitedBy(username);
        }
      };
      apply();
      return onPendingInvite(apply);
    }, [ownUsername])
  );

  const term = query.trim().toLowerCase().replace(/^@/, '');
  const searching = term.length >= 2;

  useEffect(() => {
    if (!user) return;
    setSearchError(null);
    if (term.length < 2) {
      setResults([]);
      setSearchedFor(null);
      return;
    }
    let active = true;
    const id = setTimeout(async () => {
      const { data, error: failed } = await supabase
        .from('profiles')
        .select('*')
        .or(searchFilter(term))
        .neq('id', user.id)
        .not('username', 'like', 'eater\\_%')
        .limit(12);
      if (!active) return;
      if (failed) {
        setResults([]);
        setSearchedFor(null);
        setSearchError(errorText(failed, 'could not search right now.'));
        return;
      }
      setResults(data ?? []);
      setSearchedFor(term);
    }, 250);
    return () => {
      active = false;
      clearTimeout(id);
    };
  }, [term, user, searchTry]);

  const searchPending = searching && searchedFor !== term && !searchError;
  const incoming = rows.filter((r) => r.status === 'pending' && r.addressee_id === user?.id);
  const outgoing = rows.filter((r) => r.status === 'pending' && r.requester_id === user?.id);
  const foodies = rows.filter((r) => r.status === 'accepted');
  const noOneYet = circleKnown && !foodies.length && !incoming.length;
  const relation = (id: string) => rows.find((r) => r.other?.id === id);
  // Drop anyone who became a foodie or sent you a request since this loaded; keep ones you just asked.
  const suggested = (suggestions ?? []).filter((s) => {
    const rel = relation(s.id);
    return !rel || (rel.status === 'pending' && rel.requester_id === user?.id);
  });
  const mayKnow = suggested.filter((s) => s.mutual_count > 0);
  const reviewers = suggested.filter((s) => s.mutual_count === 0);

  async function add(target: Someone) {
    if (!user || relation(target.id) || adding.current.has(target.id)) return;
    adding.current.add(target.id);
    const tempId = `pending-${target.id}`;
    const now = new Date().toISOString();
    loadRequest.current += 1;
    setError(null);
    setRows((current) => [
      ...current,
      {
        id: tempId,
        requester_id: user.id,
        addressee_id: target.id,
        status: 'pending',
        created_at: now,
        updated_at: now,
        other: { created_at: now, ...target },
      },
    ]);
    buzz.success();
    const { error: addError } = await supabase
      .from('friendships')
      .insert({ requester_id: user.id, addressee_id: target.id, status: 'pending' });
    adding.current.delete(target.id);
    if (addError) {
      setRows((current) => current.filter((r) => r.id !== tempId));
      buzz.error();
      setError(errorText(addError, 'could not send that request.'));
      return;
    }
    load();
  }

  // Once the search has found the foodie from the invite: add them, or accept if they already asked. Tried once.
  // Waits for your circle to load, so someone who already asked you is accepted rather than asked again.
  const inviter = invitedBy && circleKnown && searchedFor === invitedBy ? results.find((p) => p.username === invitedBy) : null;
  const inviterMissing = !!invitedBy && circleKnown && searchedFor === invitedBy && !inviter;
  useEffect(() => {
    if (inviterMissing) setInvitedBy(null);
    if (!inviter) return;
    setInvitedBy(null);
    const row = rows.find((r) => r.other?.id === inviter.id);
    if (!row) add(inviter);
    else if (row.status === 'pending' && row.addressee_id === user?.id) accept(row);
    // `add` and `accept` only read what was current when the search came back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inviter, inviterMissing]);

  async function accept(row: Row) {
    loadRequest.current += 1;
    setError(null);
    setRows((current) =>
      current.map((r) => (r.id === row.id ? { ...r, status: 'accepted', updated_at: new Date().toISOString() } : r))
    );
    dropRequest(row.id);
    buzz.success();
    const { error: acceptError } = await supabase
      .from('friendships')
      .update({ status: 'accepted', updated_at: new Date().toISOString() })
      .eq('id', row.id);
    if (acceptError) {
      setRows((current) => current.map((r) => (r.id === row.id ? row : r)));
      buzz.error();
      setError(errorText(acceptError, 'could not accept that request.'));
      if (user) refreshRequests(user.id);
      return;
    }
    load();
  }

  async function decline(row: Row) {
    loadRequest.current += 1;
    setError(null);
    setRows((current) => current.filter((r) => r.id !== row.id));
    dropRequest(row.id);
    buzz.tick();
    const { error: declineError } = await supabase
      .from('friendships')
      .delete()
      .eq('id', row.id)
      .eq('status', 'pending');
    if (declineError) {
      setRows((current) => [...current, row]);
      buzz.error();
      setError(errorText(declineError, 'could not remove that request.'));
      if (user) refreshRequests(user.id);
      return;
    }
    load();
  }

  function remove(row: Row) {
    const name = (row.other?.display_name || row.other?.username || 'this foodie').toLowerCase();
    buzz.tick();
    confirmDestructive(
      `remove ${name}?`,
      "you'll stop seeing each other's plates. they won't be told.",
      'remove',
      async () => {
        loadRequest.current += 1;
        setError(null);
        setRows((current) => current.filter((r) => r.id !== row.id));
        try {
          await removeFoodie(row.id);
          buzz.success();
        } catch (err) {
          setRows((current) => [...current, row]);
          buzz.error();
          setError(errorText(err, 'could not remove them.'));
          return;
        }
        load();
      }
    );
  }

  const suggestion = (s: Suggestion, i: number, note: string) => (
    <Person key={s.id} profile={s} first={i === 0} note={note}>
      {relation(s.id) ? (
        <Text style={styles.status}>requested</Text>
      ) : (
        <Button label="add" size="sm" variant="secondary" onPress={() => add(s)} />
      )}
    </Person>
  );

  return (
    <Screen scroll tabbed contentStyle={styles.content}>
      <Text style={styles.title}>circle</Text>

      <TextField
        autoCapitalize="none"
        autoCorrect={false}
        value={query}
        onChangeText={(text) => {
          setQuery(text);
          // Typing something else drops the invite, so a later search for them doesn't add them by itself.
          if (text !== invitedBy) setInvitedBy(null);
        }}
        placeholder="find foodies"
        returnKeyType="search"
        leading={<Icon ios="magnifyingglass" md="search" color={colors.textMuted} size={16} />}
      />

      {error && error !== searchError ? <Text style={styles.error}>{error}</Text> : null}

      {!searching && loaded ? (
        <InviteCard username={canInvite(ownUsername) ? ownUsername : null} noOneYet={noOneYet} />
      ) : null}

      {searching ? (
        <Section label="results">
          {searchPending && results.length === 0 ? <PeopleSkeleton count={2} /> : null}
          {searchError ? (
            <View style={styles.searchFailed}>
              <Text style={styles.muted}>{searchError}</Text>
              <Button
                label="try again"
                size="sm"
                variant="secondary"
                onPress={() => {
                  if (!circleKnown) load();
                  setSearchTry((n) => n + 1);
                }}
              />
            </View>
          ) : null}
          {!searchPending && !searchError && results.length === 0 ? (
            <Text style={styles.muted}>no foodies by that name</Text>
          ) : null}
          {results.map((p, i) => {
            const rel = relation(p.id);
            return (
              <Person key={p.id} profile={p} first={i === 0}>
                {rel?.status === 'pending' && rel.addressee_id === user?.id ? (
                  <Button label="accept" size="sm" onPress={() => accept(rel)} />
                ) : rel ? (
                  <Text style={styles.status}>{rel.status === 'accepted' ? 'foodie' : 'requested'}</Text>
                ) : (
                  <Button label="add" size="sm" variant="secondary" onPress={() => add(p)} />
                )}
              </Person>
            );
          })}
        </Section>
      ) : !loaded ? (
        <Section label="foodies">
          <PeopleSkeleton count={4} />
        </Section>
      ) : (
        <>
          {incoming.length ? (
            <Section label="requests">
              {incoming.map((r, i) => (
                <Person key={r.id} profile={r.other} first={i === 0}>
                  <View style={styles.actions}>
                    <Button label="decline" size="sm" variant="secondary" onPress={() => decline(r)} />
                    <Button label="accept" size="sm" onPress={() => accept(r)} />
                  </View>
                </Person>
              ))}
            </Section>
          ) : null}

          {foodies.length ? <PlansSection /> : null}

          {noOneYet ? null : (
            <Section label={foodies.length ? `foodies · ${foodies.length}` : 'foodies'}>
              {foodies.length === 0 ? <Text style={styles.muted}>find a foodie to add them</Text> : null}
              {foodies.map((r, i) => (
                <Person
                  key={r.id}
                  profile={r.other}
                  first={i === 0}
                  match={r.other ? matches.get(r.other.id) : undefined}
                >
                  <View style={styles.actions}>
                    <Button label="nudge" size="sm" variant="plain" onPress={() => setNudgeTarget(r.other ?? null)} />
                    <PressableScale
                      accessibilityRole="button"
                      accessibilityLabel={`remove ${(r.other?.display_name || r.other?.username || 'foodie').toLowerCase()}`}
                      hitSlop={8}
                      pressedScale={0.88}
                      onPress={() => remove(r)}
                      style={styles.remove}
                    >
                      <Icon ios="person.badge.minus" md="person_remove" size={17} color={colors.textMuted} />
                    </PressableScale>
                  </View>
                </Person>
              ))}
            </Section>
          )}

          {outgoing.length ? (
            <Section label="sent">
              {outgoing.map((r, i) => (
                <Person key={r.id} profile={r.other} first={i === 0}>
                  <Button
                    label="cancel"
                    size="sm"
                    variant="secondary"
                    accessibilityHint="takes back your foodie request"
                    disabled={r.id.startsWith('pending-')}
                    onPress={() => decline(r)}
                  />
                </Person>
              ))}
            </Section>
          ) : null}

          {suggestions === null ? (
            <Section label={foodies.length ? 'people you may know' : REVIEWERS_LABEL}>
              <PeopleSkeleton count={3} />
            </Section>
          ) : null}

          {mayKnow.length ? (
            <Section label="people you may know">
              {mayKnow.map((s, i) => suggestion(s, i, mutualLabel(s.mutual_count, s.mutual_names)))}
            </Section>
          ) : null}

          {reviewers.length ? (
            <Section label={REVIEWERS_LABEL}>
              <Text style={styles.sectionNote}>
                like their taste? add them, and you’ll see each other’s plates once they accept.
              </Text>
              {reviewers.map((s, i) => suggestion(s, i, reviewsLabel(s.review_count)))}
            </Section>
          ) : null}
        </>
      )}

      <NudgeSheet foodie={nudgeTarget} onClose={() => setNudgeTarget(null)} />
    </Screen>
  );
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    <Animated.View entering={FadeIn.duration(motion.enter)} style={styles.section}>
      <Text style={styles.label}>{label}</Text>
      <View>{children}</View>
    </Animated.View>
  );
}

/**
 * Invite by link (once you have a username) and, on phones, find friends from your contacts. With no one in your
 * circle yet, the invite is the bigger "bring your table" card, because friends joining is what fills the app.
 */
function InviteCard({ username, noOneYet }: { username: string | null; noOneYet: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const contacts = Platform.OS !== 'web';

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  async function share() {
    if (!username) return;
    buzz.tick();
    try {
      await shareInvite(username);
    } catch {
      buzz.error();
    }
  }

  async function copy() {
    if (!(await copyText(inviteMessage(username)))) {
      share();
      return;
    }
    buzz.success();
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1600);
  }

  if (!username && !contacts) return null;

  const bigInvite = noOneYet && !!username;
  const inviteRow = !!username && !bigInvite;
  const rows = (
    <View style={styles.invite}>
      {inviteRow ? (
        <View style={styles.row}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="invite a foodie"
            accessibilityHint="shares a link to get good eats, with your username to add"
            onPress={share}
            style={styles.inviteMain}
          >
            <View style={styles.inviteIcon}>
              <Icon ios="person.badge.plus" md="person_add" size={18} color={colors.accent} />
            </View>
            <View style={styles.rowText}>
              <Text style={styles.name} numberOfLines={1}>
                invite a foodie
              </Text>
              <Text style={styles.handle} numberOfLines={1}>
                send them a link
              </Text>
            </View>
          </PressableScale>
          <Button
            label={copied ? 'copied' : 'copy link'}
            size="sm"
            variant="plain"
            icon={copied ? <Icon ios="checkmark" md="check" size={12} color={colors.accent} /> : undefined}
            onPress={copy}
          />
        </View>
      ) : null}
      {contacts ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="find friends from your contacts"
          pressedScale={0.985}
          onPress={() => {
            buzz.tick();
            router.push('/find-friends');
          }}
          style={[styles.row, inviteRow ? styles.divider : null]}
        >
          <View style={styles.inviteIcon}>
            <Icon ios="person.crop.circle.badge.plus" md="contacts" size={18} color={colors.accent} />
          </View>
          <View style={styles.rowText}>
            <Text style={styles.name} numberOfLines={1}>
              find friends
            </Text>
            <Text style={styles.handle} numberOfLines={1}>
              see who from your contacts is here
            </Text>
          </View>
          <Icon ios="chevron.right" md="chevron_right" size={15} color={colors.textFaint} />
        </PressableScale>
      ) : null}
    </View>
  );

  return (
    <Animated.View entering={FadeIn.duration(motion.enter)} style={styles.inviteWrap}>
      {bigInvite ? <InviteFriends username={username} /> : null}
      {inviteRow || contacts ? rows : null}
    </Animated.View>
  );
}

const SKELETON_NAMES = [118, 92, 136, 104];

/** Rows shaped like `Person` (avatar, name, handle, action pill) while the circle loads. */
function PeopleSkeleton({ count }: { count: number }) {
  const styles = useStyles();
  return (
    <Skeleton>
      {Array.from({ length: count }, (_, i) => {
        const nameWidth = SKELETON_NAMES[i % SKELETON_NAMES.length];
        return (
          <View key={i} style={styles.row}>
            <Bone w={40} h={40} r={20} />
            <View style={styles.skeletonText}>
              <Bone w={nameWidth} h={11} />
              <Bone w={nameWidth - 40} h={9} />
            </View>
            <Bone w={64} h={34} r={radii.pill} />
          </View>
        );
      })}
    </Skeleton>
  );
}

function Person({
  profile,
  first,
  match,
  note,
  children,
}: {
  profile?: Someone | null;
  first?: boolean;
  /** Taste match with you, 0–100, once you've rated enough of the same spots. */
  match?: number;
  /** Replaces the handle, e.g. which foodies you have in common. */
  note?: string;
  children?: ReactNode;
}) {
  const styles = useStyles();
  const name = profile?.display_name || profile?.username || 'foodie';
  const id = profile?.id;
  return (
    <View style={[styles.row, !first && styles.divider]}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`open ${name.toLowerCase()}`}
        disabled={!id}
        pressedScale={0.98}
        onPress={() => {
          if (!id) return;
          buzz.tick();
          router.push({ pathname: '/foodie/[id]', params: { id } });
        }}
        style={styles.personMain}
      >
        <Avatar name={name} path={profile?.avatar_url} size={40} />
        <View style={styles.rowText}>
          <Text style={styles.name} numberOfLines={1}>
            {name.toLowerCase()}
          </Text>
          <Text style={styles.handle} numberOfLines={1}>
            {note ? (
              <Text style={styles.matchText}>{note}</Text>
            ) : (
              <>
                @{profile?.username}
                {match !== undefined ? <Text style={styles.matchText}>{`  ·  ${match}% taste match`}</Text> : null}
              </>
            )}
          </Text>
        </View>
      </PressableScale>
      {children}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    paddingTop: space.sm,
    gap: space.xl + 4,
  },
  title: {
    ...type.display,
    color: c.text,
    paddingTop: space.xs,
  },
  section: {
    gap: space.xs,
  },
  label: {
    ...type.eyebrow,
    color: c.textMuted,
    paddingBottom: space.xs,
  },
  sectionNote: {
    ...type.meta,
    color: c.textMuted,
    paddingBottom: space.xs,
  },
  inviteWrap: {
    gap: space.md,
  },
  invite: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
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
  personMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  matchText: {
    color: c.accent,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  remove: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inviteMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  inviteIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.accentSoft,
  },
  skeletonText: {
    flex: 1,
    gap: 7,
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
  searchFailed: {
    gap: space.sm,
    alignItems: 'flex-start',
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
