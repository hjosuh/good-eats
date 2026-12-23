import { useCallback, useState } from 'react';
import { RefreshControl, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { AvatarStack, Card, ErrorLine, StackHeader } from '@/components/recs/kit';
import { useSafetySheet } from '@/components/SafetySheet';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { radii, space, type } from '@/constants/theme';
import { confirmDestructive } from '@/lib/confirm';
import { errorText } from '@/lib/copy';
import { closePoll, deletePoll, leavePoll, loadPoll, votePoll, type Poll } from '@/lib/groups';
import { buzz } from '@/lib/haptics';
import { openInMaps } from '@/lib/openMaps';
import { UUID } from '@/lib/scores';
import { closesLabel, isOpen, pollWinner, tallyPoll } from '@/lib/together';

export default function PollScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [poll, setPoll] = useState<Poll | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);

  // Reporting takes you out of the poll, and blocking whoever made it is a reason to leave the screen too.
  const safety = useSafetySheet(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/manage');
  });

  const load = useCallback(async () => {
    if (!id || !UUID.test(id)) {
      setPoll(null);
      return;
    }
    try {
      setPoll(await loadPoll(id));
      setError(null);
    } catch (err) {
      setPoll((cur) => cur ?? null);
      setError(errorText(err, 'could not load this poll.'));
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  if (poll === undefined) {
    return (
      <Screen contentStyle={styles.content}>
        <StackHeader />
        <Skeleton style={styles.content}>
          <Bone w={220} h={26} />
          {[0, 1, 2].map((i) => (
            <Bone key={i} w="100%" h={72} r={radii.md} />
          ))}
        </Skeleton>
      </Screen>
    );
  }

  if (!poll || !user) {
    return (
      <Screen contentStyle={styles.content}>
        <StackHeader />
        <Text style={styles.muted}>{error ?? 'this poll is gone, or you’re not in it.'}</Text>
      </Screen>
    );
  }

  const me = user.id;
  const open = isOpen(poll.closes_at);
  const mine = poll.creator_id === me;
  const creator = poll.members.find((m) => m.id === poll.creator_id);
  const creatorName = creator?.display_name || creator?.username || 'this foodie';
  const tally = tallyPoll(
    poll.options.map((o) => o.id),
    poll.votes
  );
  const myVote = poll.votes.find((v) => v.user_id === me)?.option_id ?? null;
  const winnerId = pollWinner(tally);
  const winner = poll.options.find((o) => o.id === winnerId) ?? null;
  const byId = new Map(poll.members.map((m) => [m.id, m]));
  const waiting = poll.members.filter((m) => !poll.votes.some((v) => v.user_id === m.id));

  async function vote(optionId: string) {
    if (!open || saving || !poll) return;
    const next = myVote === optionId ? null : optionId;
    buzz.tick();
    const before = poll;
    setPoll({
      ...poll,
      votes: [...poll.votes.filter((v) => v.user_id !== me), ...(next ? [{ option_id: next, user_id: me }] : [])],
    });
    setSaving(true);
    try {
      await votePoll(poll.id, me, next);
    } catch (err) {
      buzz.error();
      setPoll(before);
      setError(errorText(err, 'your vote did not save.'));
    } finally {
      setSaving(false);
    }
  }

  function close() {
    if (!poll) return;
    confirmDestructive('close voting now?', 'nobody can vote after this.', 'close', async () => {
      try {
        await closePoll(poll.id);
        buzz.success();
        load();
      } catch (err) {
        setError(errorText(err, 'could not close the poll.'));
      }
    });
  }

  function remove() {
    if (!poll) return;
    const leaving = !mine;
    confirmDestructive(
      leaving ? 'leave this poll?' : 'delete this poll?',
      leaving ? 'your vote goes with you.' : 'it disappears for everyone.',
      leaving ? 'leave' : 'delete',
      async () => {
        try {
          await (leaving ? leavePoll(poll.id, me) : deletePoll(poll.id));
          buzz.success();
          if (router.canGoBack()) router.back();
          else router.replace('/(tabs)/manage');
        } catch (err) {
          setError(errorText(err, leaving ? 'could not leave the poll.' : 'could not delete the poll.'));
        }
      }
    );
  }

  return (
    <Screen
      scroll
      contentStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.textMuted}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }
    >
      <StackHeader
        title={poll.question.toLowerCase()}
        subtitle={`${closesLabel(poll.closes_at)} · ${poll.votes.length} of ${poll.members.length} voted`}
        right={
          mine ? null : (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="report or block"
              hitSlop={10}
              pressedScale={0.9}
              onPress={() => safety.open({ type: 'poll', id: poll.id, userId: poll.creator_id, name: creatorName })}
            >
              <Icon ios="ellipsis" md="more_horiz" size={20} color={colors.text} />
            </PressableScale>
          )
        }
      />
      <ErrorLine text={error} />

      <View style={styles.options}>
        {poll.options.map((o, i) => {
          const t = tally[i];
          const picked = myVote === o.id;
          return (
            <PressableScale
              key={o.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: picked, disabled: !open }}
              accessibilityLabel={`${o.place.name}, ${t.votes} ${t.votes === 1 ? 'vote' : 'votes'}`}
              disabled={!open}
              pressedScale={0.985}
              onPress={() => vote(o.id)}
              style={[styles.option, picked && { borderColor: colors.accent }]}
            >
              <View style={[styles.bar, { width: `${Math.round(t.share * 100)}%`, backgroundColor: t.leading ? colors.accentSoft : colors.fill }]} />
              <View style={styles.optionRow}>
                <View style={[styles.radio, picked && { borderColor: colors.accent, backgroundColor: colors.accent }]}>
                  {picked ? <Icon ios="checkmark" md="check" size={12} color={colors.onAccent} /> : null}
                </View>
                <View style={styles.flex}>
                  <Text style={styles.name} numberOfLines={1}>
                    {o.place.name.toLowerCase()}
                  </Text>
                  {o.place.address ? (
                    <Text style={styles.muted} numberOfLines={1}>
                      {o.place.address.toLowerCase()}
                    </Text>
                  ) : null}
                </View>
                <AvatarStack people={t.voters.map((v) => byId.get(v) ?? { id: v })} />
                <Text style={styles.count}>{t.votes}</Text>
              </View>
            </PressableScale>
          );
        })}
      </View>

      {open ? (
        <Text style={styles.muted}>
          {myVote ? 'tap your pick again to take your vote back.' : 'tap a spot to vote. you can change it until voting closes.'}
        </Text>
      ) : null}

      {winner ? (
        <Card style={styles.winner}>
          <Text style={styles.eyebrow}>{open ? 'leading' : 'the circle picked'}</Text>
          <Text style={styles.winnerName}>{winner.place.name.toLowerCase()}</Text>
          <View style={styles.actions}>
            <Button
              label="make it a plan"
              size="sm"
              onPress={() =>
                router.push({ pathname: '/plan/new', params: { place: winner.place.id, poll: poll.id } })
              }
            />
            <Button
              label="directions"
              size="sm"
              variant="secondary"
              onPress={() => openInMaps(winner.place).catch(() => setError('could not open maps.'))}
            />
            <Button
              label="spot page"
              size="sm"
              variant="plain"
              onPress={() => router.push({ pathname: '/place/[id]', params: { id: winner.place.id } })}
            />
          </View>
        </Card>
      ) : !open ? (
        <Text style={styles.muted}>{poll.votes.length ? 'it’s a tie. time for a coin flip.' : 'nobody voted.'}</Text>
      ) : null}

      {open && waiting.length ? (
        <View style={styles.block}>
          <Text style={styles.label}>still deciding</Text>
          <View style={styles.waiting}>
            <AvatarStack people={waiting} />
            <Text style={styles.muted} numberOfLines={1}>
              {waiting
                .slice(0, 3)
                .map((m) => (m.display_name || m.username).toLowerCase())
                .join(', ')}
              {waiting.length > 3 ? ` & ${waiting.length - 3} more` : ''}
            </Text>
          </View>
        </View>
      ) : null}

      <View style={styles.footer}>
        {mine && open ? <Button label="close voting" variant="secondary" onPress={close} /> : null}
        <Button label={mine ? 'delete poll' : 'leave poll'} variant="danger" onPress={remove} />
      </View>
      {safety.sheet}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    gap: space.lg,
  },
  flex: {
    flex: 1,
    gap: 2,
  },
  muted: {
    ...type.meta,
    color: c.textMuted,
  },
  options: {
    gap: space.sm,
  },
  option: {
    borderRadius: radii.md,
    backgroundColor: c.card,
    borderWidth: 1.5,
    borderColor: 'transparent',
    overflow: 'hidden',
  },
  bar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    minHeight: 64,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: c.textFaint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    ...type.name,
    color: c.text,
  },
  count: {
    ...type.name,
    color: c.text,
    minWidth: 18,
    textAlign: 'right',
  },
  winner: {
    gap: space.sm,
  },
  eyebrow: {
    ...type.eyebrow,
    color: c.accent,
  },
  winnerName: {
    ...type.title,
    color: c.text,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    marginTop: space.xs,
  },
  block: {
    gap: space.sm,
  },
  label: {
    ...type.label,
    color: c.textMuted,
  },
  waiting: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  footer: {
    gap: space.sm,
    marginTop: space.lg,
  },
}));
