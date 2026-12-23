import { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { gutter, motion, radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { canPromptForPush, registerForPush } from '@/lib/push';
import { tutorialSeenKey } from '@/lib/tutorial';

type Tip = 'intro' | 'contacts' | 'push';
/** Finding friends during sign-up already covers the contacts tip. */
export function markContactsTipSeen(userId: string) {
  AsyncStorage.setItem(KEY(userId, 'contacts'), '1').catch(() => undefined);
}

const KEY = (userId: string, tip: Tip) => `goodeats.tip.${tip}.${userId}`;

/**
 * One tip at a time at the top of the feed for someone new: how "post to unlock" works, then finding friends
 * from contacts while their circle is empty, then (only after their first plate) turning on push alerts.
 * Each one goes away for good once it's used or dismissed.
 */
export function FirstRunCard({
  posted,
  foodies,
  asked,
}: {
  posted: boolean;
  foodies: number;
  /** Someone is already waiting on a request, which is shown above and matters more than finding others. */
  asked: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const [dismissed, setDismissed] = useState<Record<Tip, boolean> | null>(null);
  const [canAskPush, setCanAskPush] = useState(false);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    const tips: Tip[] = ['intro', 'contacts', 'push'];
    Promise.all(tips.map((tip) => AsyncStorage.getItem(KEY(user.id, tip)).catch(() => null))).then((values) => {
      if (alive) setDismissed({ intro: !!values[0], contacts: !!values[1], push: !!values[2] });
    });
    canPromptForPush().then((can) => alive && setCanAskPush(can));
    // The tour opens by itself once per account on this phone (new accounts, and testers updating to it).
    AsyncStorage.getItem(tutorialSeenKey(user.id))
      .then((seen) => {
        if (alive && !seen) router.push('/tutorial');
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [user]);

  if (!user || !dismissed) return null;

  const dismiss = (tip: Tip) => {
    buzz.tick();
    setDismissed((current) => (current ? { ...current, [tip]: true } : current));
    AsyncStorage.setItem(KEY(user.id, tip), '1').catch(() => undefined);
  };

  const tip: Tip | null = !dismissed.intro
    ? 'intro'
    : foodies === 0 && !asked && !dismissed.contacts && Platform.OS !== 'web'
      ? 'contacts'
      : posted && canAskPush && !dismissed.push
        ? 'push'
        : null;
  if (!tip) return null;

  const card = (
    icon: [SFSymbol, AndroidSymbol],
    title: string,
    body: React.ReactNode,
    action: string,
    onAction: () => void
  ) => (
    <Animated.View
      key={tip}
      entering={FadeIn.duration(motion.enter)}
      exiting={FadeOut.duration(motion.exit)}
      style={styles.card}
    >
      <View style={styles.head}>
        <View style={styles.icon}>
          <Icon ios={icon[0]} md={icon[1]} size={16} color={colors.accent} />
        </View>
        <Text style={styles.title}>{title}</Text>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="dismiss tip"
          hitSlop={10}
          pressedScale={0.9}
          onPress={() => dismiss(tip)}
        >
          <Icon ios="xmark" md="close" size={14} color={colors.textMuted} />
        </PressableScale>
      </View>
      {body}
      <Button label={action} size="sm" style={styles.action} onPress={onAction} />
    </Animated.View>
  );

  if (tip === 'intro') {
    return (
      <View style={styles.wrap}>
        {card(
          ['lock.open', 'lock_open'],
          'how good eats works',
          <View style={styles.points}>
            <Point text="post a photo of whatever you’re eating, whenever you eat." />
            <Point text="your circle’s plates for the day unlock once you’ve posted one too." />
            <Point text="missed a meal? add it late from your calendar. no streaks, no pressure." />
          </View>,
          'take the full tour',
          () => {
            dismiss('intro');
            router.push('/tutorial');
          }
        )}
      </View>
    );
  }

  if (tip === 'contacts') {
    return (
      <View style={styles.wrap}>
        {card(
          ['person.2', 'group'],
          'find your friends',
          <Text style={styles.body}>see who from your contacts is already on good eats, and add them in a tap.</Text>,
          'check my contacts',
          () => {
            buzz.tick();
            router.push('/find-friends');
          }
        )}
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      {card(
        ['bell', 'notifications'],
        'know when your foodies eat',
        <Text style={styles.body}>
          get a buzz when your circle posts, reacts or comments. you can pick which ones in settings.
        </Text>,
        'turn on alerts',
        async () => {
          await registerForPush(true);
          dismiss('push');
        }
      )}
    </View>
  );
}

function Point({ text }: { text: string }) {
  const styles = useStyles();
  return (
    <View style={styles.point}>
      <View style={styles.dot} />
      <Text style={styles.body}>{text}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: {
    paddingHorizontal: gutter,
    marginBottom: space.lg,
  },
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
    color: c.text,
    flex: 1,
  },
  points: {
    gap: space.xs,
  },
  point: {
    flexDirection: 'row',
    gap: space.sm,
    alignItems: 'flex-start',
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    marginTop: 9,
    backgroundColor: c.accent,
  },
  body: {
    ...type.body,
    color: c.textMuted,
    flex: 1,
  },
  action: {
    alignSelf: 'flex-start',
    marginTop: space.xs,
  },
}));
