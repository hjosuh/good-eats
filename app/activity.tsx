import { useCallback, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, type Href } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Card, EmptyNote, ErrorLine, Section, StackHeader } from '@/components/recs/kit';
import { Avatar } from '@/components/ui/Avatar';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { motion, space, type } from '@/constants/theme';
import {
  activityHref,
  activitySections,
  describeActivity,
  loadActivity,
  markActivitySeen,
  type ActivityItem,
} from '@/lib/activity';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import { timeAgo } from '@/lib/meals';

/**
 * Everything that happened to you in one place: reactions, comments, @mentions, tags, foodie requests, recs,
 * shared lists and nudges. It works the same whether or not push alerts are on.
 */
export default function ActivityScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const [items, setItems] = useState<ActivityItem[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      setItems(await loadActivity());
      setError(null);
      markActivitySeen(user.id).catch(() => undefined);
    } catch (err) {
      setError(errorText(err, 'could not load your activity.'));
      setItems((current) => current ?? []);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const sections = activitySections(items ?? []);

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
      <StackHeader title="activity" />
      <ErrorLine text={error} />
      {items === null ? (
        <Card>
          <Skeleton>
            {[160, 120, 190, 140, 110].map((w, i) => (
              <View key={i} style={[styles.row, i > 0 && styles.divider]}>
                <Bone w={40} h={40} r={20} />
                <View style={styles.text}>
                  <Bone w={w} h={11} />
                  <Bone w={44} h={9} />
                </View>
              </View>
            ))}
          </Skeleton>
        </Card>
      ) : items.length === 0 ? (
        <EmptyNote
          ios="bell"
          md="notifications"
          title="nothing yet"
          body="reactions, comments, foodie requests and recs show up here."
        />
      ) : (
        sections.map((section) => (
          <Animated.View key={section.title} entering={FadeIn.duration(motion.enter)}>
            <Section label={section.title}>
              <Card>
                {section.items.map((item, i) => (
                  <Row key={`${item.kind}:${item.key}`} item={item} first={i === 0} />
                ))}
              </Card>
            </Section>
          </Animated.View>
        ))
      )}
    </Screen>
  );
}

function Row({ item, first }: { item: ActivityItem; first: boolean }) {
  const styles = useStyles();
  const name = item.actor_name.toLowerCase();
  const text = describeActivity(item);
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${name} ${text}, ${timeAgo(item.created_at)} ago`}
      pressedScale={0.985}
      onPress={() => {
        buzz.tick();
        router.push(activityHref(item) as Href);
      }}
      style={[styles.row, !first && styles.divider]}
    >
      <Avatar name={item.actor_name} path={item.actor_avatar} size={40} />
      <View style={styles.text}>
        <Text style={styles.line} numberOfLines={3}>
          <Text style={styles.name}>{name}</Text> {text}
        </Text>
        <Text style={styles.time}>{timeAgo(item.created_at)}</Text>
      </View>
    </PressableScale>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    gap: space.xl,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  text: {
    flex: 1,
    gap: 3,
  },
  line: {
    ...type.body,
    color: c.text,
  },
  name: {
    ...type.name,
    color: c.text,
  },
  time: {
    ...type.meta,
    color: c.textMuted,
  },
}));
