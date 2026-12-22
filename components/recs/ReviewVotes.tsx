import { useCallback } from 'react';
import { Alert, Text, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii, space } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { useReviewVotes } from '@/lib/reviewVotes';
import { countLabel } from '@/lib/votes';

/**
 * Thumbs up / thumbs down under a review, each with its count. Tapping the one you picked takes it back.
 * On your own review the counts show but can't be tapped.
 */
export function ReviewVotes({ reviewId, mine }: { reviewId: string; mine?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const canVote = !!user && !mine;
  const onError = useCallback(() => {
    buzz.error();
    Alert.alert('couldn’t save your vote', 'check your connection and try again.');
  }, []);
  const { tally, loaded, vote } = useReviewVotes(reviewId, canVote ? user.id : null, onError);
  const ready = canVote && loaded;

  const thumb = (dir: 1 | -1) => {
    const on = tally.mine === dir;
    const count = dir === 1 ? tally.ups : tally.downs;
    const word = dir === 1 ? 'helpful' : 'not helpful';
    const label = `${count} ${count === 1 ? 'person' : 'people'} found this ${word}`;
    return (
      <PressableScale
        accessibilityRole={canVote ? 'button' : 'text'}
        accessibilityLabel={canVote ? `${on ? 'remove your' : 'mark as'} ${word}. ${label}` : label}
        accessibilityState={canVote ? { selected: on } : undefined}
        disabled={!ready}
        hitSlop={6}
        pressedScale={0.9}
        onPress={() => {
          buzz.tick();
          vote(dir);
        }}
        style={[styles.pill, on && styles.pillOn, canVote && !loaded && styles.pillWaiting]}
      >
        <Icon
          ios={dir === 1 ? (on ? 'hand.thumbsup.fill' : 'hand.thumbsup') : on ? 'hand.thumbsdown.fill' : 'hand.thumbsdown'}
          md={dir === 1 ? 'thumb_up' : 'thumb_down'}
          size={14}
          color={on ? colors.accent : colors.textMuted}
        />
        {count > 0 ? <Text style={[styles.count, on && styles.countOn]}>{countLabel(count)}</Text> : null}
      </PressableScale>
    );
  };

  // Nothing to show on your own review until someone has voted.
  if (!canVote && tally.ups === 0 && tally.downs === 0) return null;

  return (
    <View style={styles.row}>
      {canVote ? <Text style={styles.ask}>helpful?</Text> : null}
      {thumb(1)}
      {thumb(-1)}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  ask: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.textFaint,
    marginRight: 2,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 30,
    minWidth: 40,
    paddingHorizontal: 11,
    borderRadius: radii.pill,
    backgroundColor: c.fill,
    justifyContent: 'center',
  },
  pillOn: {
    backgroundColor: c.accentSoft,
  },
  pillWaiting: {
    opacity: 0.5,
  },
  count: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: c.textMuted,
    fontVariant: ['tabular-nums'],
  },
  countOn: {
    color: c.accent,
  },
}));
