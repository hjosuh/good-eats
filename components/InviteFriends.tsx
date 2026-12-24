import { useState } from 'react';
import { Share, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { INVITE_GOAL, inviteMessage } from '@/lib/invite';

/** A placeholder username (`eater_…`) isn't one to hand out, so those accounts aren't asked to invite yet. */
export function canInvite(username: string | null | undefined): username is string {
  return !!username && !username.startsWith('eater_');
}

/**
 * Asks someone whose circle is empty to send their invite link to a few friends, so their feed isn't empty after
 * their first plate. Never required: every screen that shows it has its own way on.
 */
export function InviteFriends({
  username,
  onSent,
}: {
  username: string | null | undefined;
  /** Hears each time the share sheet says an invite went out. */
  onSent?: (sent: number) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [sent, setSent] = useState(0);
  if (!canInvite(username)) return null;

  async function share() {
    buzz.tick();
    try {
      const result = await Share.share({ message: inviteMessage(username) });
      // iPhone says when the sheet was closed without sending. Android can't tell, so it counts every time.
      if (result.action === Share.dismissedAction) return;
      const next = sent + 1;
      setSent(next);
      onSent?.(next);
      if (next === INVITE_GOAL) buzz.success();
    } catch {
      buzz.error();
    }
  }

  const done = sent >= INVITE_GOAL;
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.icon}>
          <Icon ios="person.2.fill" md="person_add" size={16} color={colors.accent} />
        </View>
        <Text style={styles.title}>{done ? 'table’s set' : 'bring your table'}</Text>
        <View
          style={styles.progress}
          accessible
          accessibilityLabel={`${Math.min(sent, INVITE_GOAL)} of ${INVITE_GOAL} invites sent`}
        >
          <View style={styles.dots}>
            {Array.from({ length: INVITE_GOAL }, (_, i) => (
              <View key={i} style={[styles.dot, i < sent && styles.dotOn]} />
            ))}
          </View>
          <Text style={styles.count}>
            {Math.min(sent, INVITE_GOAL)} of {INVITE_GOAL}
          </Text>
        </View>
      </View>
      <Text style={styles.body}>
        {done
          ? 'once they join and add you, you’ll see each other’s plates. nudge them if they go quiet.'
          : `good eats is quiet until your people are here. send your link to ${INVITE_GOAL} friends so there’s something to unlock.`}
      </Text>
      <Button
        label={sent === 0 ? 'invite friends' : done ? 'invite more' : 'invite another'}
        size="sm"
        variant={done ? 'secondary' : 'primary'}
        style={styles.action}
        onPress={share}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: {
    padding: space.lg,
    gap: space.sm,
    borderRadius: radii.md,
    backgroundColor: c.card,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  icon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.accentSoft,
  },
  title: {
    ...type.place,
    fontSize: 19,
    lineHeight: 24,
    flex: 1,
    color: c.text,
  },
  progress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  dots: {
    flexDirection: 'row',
    gap: 5,
  },
  count: {
    ...type.meta,
    color: c.textMuted,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: c.accent,
  },
  dotOn: {
    backgroundColor: c.accent,
  },
  body: {
    ...type.body,
    color: c.textMuted,
  },
  action: {
    alignSelf: 'flex-start',
    marginTop: space.xs,
  },
}));
