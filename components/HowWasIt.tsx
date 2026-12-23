import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { RateSheet } from '@/components/recs/RateSheet';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { gutter, motion, space, type } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import { ratePlace, spotToRate, type UnratedSpot } from '@/lib/recs';

const DAYS = 3;
const KEEP = 30;
const key = (userId: string) => `goodeats.howWasIt.skipped.${userId}`;

async function skippedPlates(userId: string): Promise<string[]> {
  try {
    const saved: unknown = JSON.parse((await AsyncStorage.getItem(key(userId))) ?? '[]');
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * After you post from a spot you haven't rated, asks how it was, at the top of the feed. It waits there quietly
 * (nothing opens by itself) until you rate the spot, dismiss it, or a few days pass. `reload` changes with each load.
 */
export function HowWasIt({ reload }: { reload: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const userId = user?.id;
  const [spot, setSpot] = useState<UnratedSpot | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    // The feed's first load has to say whether there are any plates to ask about.
    if (!userId || !reload || open) return;
    const request = ++latest.current;
    skippedPlates(userId)
      .then((skipped) => spotToRate(userId, DAYS, skipped))
      .then(
        (next) => request === latest.current && setSpot(next),
        () => undefined
      );
  }, [userId, reload, open]);

  if (!userId || !spot) return null;
  const name = spot.name.toLowerCase();

  async function skip(plate: UnratedSpot) {
    if (!userId) return;
    latest.current += 1;
    buzz.tick();
    setSpot(null);
    const skipped = await skippedPlates(userId);
    AsyncStorage.setItem(key(userId), JSON.stringify([plate.postId, ...skipped].slice(0, KEEP))).catch(() => {});
  }

  async function save(rated: UnratedSpot, score: number) {
    if (!userId) return;
    latest.current += 1;
    setError(null);
    try {
      await ratePlace(userId, rated.placeId, score);
      latest.current += 1;
      buzz.success();
      setSpot(null);
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not save your score.'));
    }
  }

  return (
    <>
      <Animated.View
        entering={FadeIn.duration(motion.enter)}
        exiting={FadeOut.duration(motion.exit)}
        style={styles.wrap}
      >
        <View style={styles.row}>
          <View style={styles.text}>
            <Text style={styles.title} numberOfLines={2}>
              how was {name}?
            </Text>
            <Text style={styles.muted}>rate it so your foodies know.</Text>
          </View>
          <Button label="rate it" accessibilityLabel={`rate ${name}`} size="sm" onPress={() => setOpen(true)} />
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={`don’t rate ${name}`}
            hitSlop={10}
            pressedScale={0.9}
            onPress={() => skip(spot)}
          >
            <Icon ios="xmark" md="close" size={14} color={colors.textMuted} />
          </PressableScale>
        </View>
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
      </Animated.View>
      <RateSheet
        open={open}
        name={spot.name}
        current={null}
        onClose={() => setOpen(false)}
        onSave={(score) => save(spot, score)}
        onRemove={() => undefined}
        onReview={(score) =>
          router.push({ pathname: '/review/[placeId]', params: { placeId: spot.placeId, score: String(score) } })
        }
      />
    </>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: {
    paddingHorizontal: gutter,
    marginBottom: space.lg,
    gap: space.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  text: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...type.place,
    fontSize: 19,
    lineHeight: 24,
    color: c.text,
  },
  muted: {
    ...type.meta,
    color: c.textMuted,
  },
  error: {
    ...type.meta,
    color: c.danger,
  },
}));
