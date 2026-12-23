import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles } from '@/contexts/ThemeContext';
import { gutter, motion, space, type } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { dropRequest, restoreRequest, useFoodieRequests, type FoodieRequest } from '@/lib/foodieRequests';
import { buzz } from '@/lib/haptics';
import { acceptFoodie, declineFoodie, personName } from '@/lib/recs';

const SHOWN = 3;

/** Foodie requests waiting on you, at the top of the feed until each one is answered. */
export function RequestsCard({ onAccepted }: { onAccepted: () => void }) {
  const styles = useStyles();
  const requests = useFoodieRequests();
  const [error, setError] = useState<string | null>(null);

  async function answer(request: FoodieRequest, accept: boolean) {
    setError(null);
    dropRequest(request.id);
    if (accept) buzz.success();
    else buzz.tick();
    try {
      await (accept ? acceptFoodie(request.id) : declineFoodie(request.id));
      if (accept) onAccepted();
    } catch (err) {
      restoreRequest(request);
      buzz.error();
      setError(errorText(err, 'that did not go through.'));
    }
  }

  if (!requests.length) return null;
  const more = requests.length - SHOWN;

  return (
    <Animated.View
      entering={FadeIn.duration(motion.enter)}
      exiting={FadeOut.duration(motion.exit)}
      style={styles.wrap}
    >
      <Text style={styles.label}>{requests.length === 1 ? 'wants to be foodies' : 'want to be foodies'}</Text>
      {requests.slice(0, SHOWN).map((request, i) => {
        const { person } = request;
        const name = personName(person).toLowerCase();
        return (
          <View key={request.id} style={[styles.row, i > 0 && styles.divider]}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={`open ${name}`}
              pressedScale={0.98}
              onPress={() => router.push({ pathname: '/foodie/[id]', params: { id: person.id } })}
              style={styles.person}
            >
              <Avatar name={name} path={person.avatar_url} size={40} />
              <View style={styles.text}>
                <Text style={styles.name} numberOfLines={1}>
                  {name}
                </Text>
                <Text style={styles.muted} numberOfLines={1}>
                  @{person.username}
                </Text>
              </View>
            </PressableScale>
            <Button
              label="decline"
              accessibilityLabel={`decline ${name}`}
              size="sm"
              variant="secondary"
              onPress={() => answer(request, false)}
            />
            <Button
              label="accept"
              accessibilityLabel={`accept ${name}`}
              size="sm"
              onPress={() => answer(request, true)}
            />
          </View>
        );
      })}
      {more > 0 ? (
        <Button
          label={`see ${more} more`}
          variant="plain"
          size="sm"
          style={styles.more}
          onPress={() => router.push('/(tabs)/manage')}
        />
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </Animated.View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: {
    paddingHorizontal: gutter,
    marginBottom: space.lg,
  },
  label: {
    ...type.meta,
    color: c.textMuted,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.sm,
    minHeight: 60,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  person: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  text: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...type.name,
    color: c.text,
  },
  muted: {
    ...type.meta,
    color: c.textMuted,
  },
  more: {
    alignSelf: 'flex-start',
    paddingHorizontal: 0,
  },
  error: {
    ...type.meta,
    color: c.danger,
  },
}));
