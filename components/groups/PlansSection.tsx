import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { motion, radii, space, type } from '@/constants/theme';
import { myGroups, type PlanSummary, type PollSummary } from '@/lib/groups';
import { closesLabel, planCountLabel, splitPlans } from '@/lib/together';

function shortWhen(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase();
  if (d.toDateString() === today.toDateString()) return `today · ${time}`;
  if (d.toDateString() === tomorrow.toDateString()) return `tomorrow · ${time}`;
  return `${d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }).toLowerCase()} · ${time}`;
}

/** Open polls and upcoming plans on the circle tab, with buttons to start either. */
export function PlansSection() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const [data, setData] = useState<{ polls: PollSummary[]; plans: PlanSummary[] } | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      myGroups(user.id).then(setData, () => setData((d) => d ?? { polls: [], plans: [] }));
    }, [user])
  );

  const upcoming = data ? splitPlans(data.plans).upcoming : [];
  const rows = [
    ...(data?.polls ?? []).map((p) => ({ kind: 'poll' as const, p })),
    ...upcoming.map((p) => ({ kind: 'plan' as const, p })),
  ];

  return (
    <Animated.View entering={FadeIn.duration(motion.enter)} style={styles.section}>
      <Text style={styles.label}>plans & polls</Text>
      {rows.length ? (
        <View style={styles.card}>
          {rows.map((row, i) =>
            row.kind === 'poll' ? (
              <PressableScale
                key={`poll-${row.p.id}`}
                accessibilityRole="button"
                pressedScale={0.985}
                onPress={() => router.push({ pathname: '/poll/[id]', params: { id: row.p.id } })}
                style={[styles.row, i > 0 && styles.divider]}
              >
                <View style={styles.icon}>
                  <Icon ios="list.star" md="list" size={16} color={colors.accent} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.name} numberOfLines={1}>
                    {row.p.question.toLowerCase()}
                  </Text>
                  <Text style={styles.meta}>{closesLabel(row.p.closes_at)}</Text>
                </View>
                {row.p.voted ? (
                  <Text style={styles.meta}>voted</Text>
                ) : (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>vote</Text>
                  </View>
                )}
              </PressableScale>
            ) : (
              <PressableScale
                key={`plan-${row.p.id}`}
                accessibilityRole="button"
                pressedScale={0.985}
                onPress={() => router.push({ pathname: '/plan/[id]', params: { id: row.p.id } })}
                style={[styles.row, i > 0 && styles.divider]}
              >
                <View style={styles.icon}>
                  <Icon ios="calendar" md="calendar_today" size={16} color={colors.accent} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.name} numberOfLines={1}>
                    {row.p.title.toLowerCase()}
                  </Text>
                  <Text style={styles.meta} numberOfLines={1}>
                    {[shortWhen(row.p.starts_at), row.p.place?.name.toLowerCase(), planCountLabel(row.p.statuses)]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                {row.p.status === 'invited' ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>answer</Text>
                  </View>
                ) : (
                  <Text style={styles.meta}>{row.p.status === 'out' ? 'can’t' : row.p.status}</Text>
                )}
              </PressableScale>
            )
          )}
        </View>
      ) : data ? (
        <Text style={styles.meta}>can’t decide where to eat? start a poll, or lock in a plan with your foodies.</Text>
      ) : null}
      <View style={styles.buttons}>
        <Button
          label="start a poll"
          size="sm"
          variant="secondary"
          style={styles.flexButton}
          onPress={() => router.push('/poll/new')}
        />
        <Button
          label="make a plan"
          size="sm"
          variant="secondary"
          style={styles.flexButton}
          onPress={() => router.push('/plan/new')}
        />
      </View>
    </Animated.View>
  );
}

const useStyles = makeStyles((c) => ({
  section: {
    gap: space.sm,
  },
  label: {
    ...type.label,
    color: c.textMuted,
  },
  card: {
    borderRadius: radii.md,
    backgroundColor: c.card,
    paddingHorizontal: space.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 60,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  icon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.accentSoft,
  },
  flex: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...type.name,
    color: c.text,
  },
  meta: {
    ...type.meta,
    color: c.textMuted,
  },
  badge: {
    paddingHorizontal: space.sm,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: c.accent,
  },
  badgeText: {
    ...type.meta,
    fontSize: 12,
    color: c.onAccent,
  },
  buttons: {
    flexDirection: 'row',
    gap: space.sm,
  },
  flexButton: {
    flex: 1,
  },
}));
