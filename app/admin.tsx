import { useCallback, useState } from 'react';
import { RefreshControl, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { PhotoViewer, type ViewerPhoto } from '@/components/PhotoViewer';
import { Card, EmptyNote, ErrorLine, StackHeader } from '@/components/recs/kit';
import { Button } from '@/components/ui/Button';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { imageFade, radii, space, type } from '@/constants/theme';
import { adminReports, adminResolve, banFoodie, bannedFoodies, unbanFoodie, type Ban, type ReportGroup } from '@/lib/admin';
import { confirmDestructive } from '@/lib/confirm';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import { signedSource } from '@/lib/imageSource';
import { shortDate } from '@/lib/meals';

const LABEL: Record<ReportGroup['target_type'], string> = {
  post: 'plate',
  comment: 'comment',
  review: 'review',
  list: 'list',
  reaction: 'reaction',
  profile: 'profile',
  poll: 'poll',
  plan: 'plan',
};

function keyOf(r: ReportGroup) {
  return `${r.target_type}:${r.target_id}:${r.reported_user_id}`;
}

/** The moderation queue: every open report, with dismiss, remove or ban, and everyone who is banned. Only app admins can load it. */
export default function AdminScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const [rows, setRows] = useState<ReportGroup[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [bans, setBans] = useState<Ban[]>([]);
  const [photo, setPhoto] = useState<ViewerPhoto | null>(null);

  const load = useCallback(async () => {
    try {
      const [reports, banned] = await Promise.all([adminReports(), bannedFoodies()]);
      setRows(reports);
      setBans(banned);
      setError(null);
    } catch (err) {
      setRows((cur) => cur ?? []);
      setError(errorText(err, 'could not load reports.'));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function act(r: ReportGroup, action: 'dismiss' | 'remove') {
    const key = keyOf(r);
    setBusy(key);
    try {
      await adminResolve(r, action);
      buzz.success();
      setRows((cur) => cur?.filter((x) => keyOf(x) !== key) ?? null);
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'that did not go through.'));
    } finally {
      setBusy(null);
    }
  }

  async function ban(r: ReportGroup) {
    setBusy(keyOf(r));
    try {
      // What was reported goes first: its photos can only be deleted while the report is open.
      await adminResolve(r, 'remove');
      await banFoodie(r.reported_user_id);
      buzz.success();
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not ban them.'));
      setBusy(null);
      return;
    }
    await load();
    setBusy(null);
  }

  async function unban(b: Ban) {
    setBusy(b.user_id);
    try {
      await unbanFoodie(b.user_id);
      buzz.success();
      setBans((cur) => cur.filter((x) => x.user_id !== b.user_id));
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not lift the ban.'));
    } finally {
      setBusy(null);
    }
  }

  function open(r: ReportGroup) {
    // A list's photo is on its card already, so tapping one opens the list itself.
    if (r.photoUrl && r.target_type !== 'list') {
      // The plate itself may not be yours to open, but its photos are while the report is.
      buzz.tick();
      setPhoto({
        foodUrl: r.photoUrl,
        selfieUrl: r.selfieUrl,
        authorName: r.reported_name.toLowerCase(),
        caption: r.target_type === 'post' ? r.preview : null,
      });
    } else if (r.target_type === 'post' || r.target_type === 'reaction') {
      router.push({ pathname: '/post/[id]', params: { id: r.target_id } });
    } else if (r.target_type === 'list') {
      router.push({ pathname: '/list/[id]', params: { id: r.target_id } });
    } else if (r.target_type !== 'poll' && r.target_type !== 'plan') {
      // Polls and plans open only for the people in them; their text is on the card.
      router.push({ pathname: '/foodie/[id]', params: { id: r.reported_user_id } });
    }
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
      <StackHeader title="reports" subtitle={rows ? `${rows.length} open` : null} />
      <ErrorLine text={error} />
      {rows === null ? (
        <Skeleton style={styles.content}>
          {[0, 1, 2].map((i) => (
            <Bone key={i} w="100%" h={120} r={radii.md} />
          ))}
        </Skeleton>
      ) : rows.length === 0 && !error ? (
        <EmptyNote ios="checkmark.circle.fill" md="check_circle" title="all clear" body="no open reports right now." />
      ) : (
        rows.map((r) => {
          const key = keyOf(r);
          return (
            <Card key={key} style={styles.card}>
              <PressableScale accessibilityRole="button" pressedScale={0.99} onPress={() => open(r)} style={styles.top}>
                {r.photoUrl ? (
                  <Image source={signedSource(r.photoUrl)} style={styles.photo} contentFit="cover" transition={imageFade(150)} />
                ) : null}
                <View style={styles.flex}>
                  <Text style={styles.eyebrow}>
                    {LABEL[r.target_type]} by {r.reported_name.toLowerCase()} · {r.reports}{' '}
                    {r.reports === 1 ? 'report' : 'reports'}
                  </Text>
                  {r.preview ? (
                    <Text style={styles.preview} numberOfLines={4}>
                      {r.preview}
                    </Text>
                  ) : (
                    <Text style={styles.muted}>already gone</Text>
                  )}
                  <Text style={styles.muted}>
                    {r.reasons.join(', ')} · since {shortDate(r.first_reported.slice(0, 10))}
                  </Text>
                  {r.details.slice(0, 3).map((d, i) => (
                    <Text key={i} style={styles.detail} numberOfLines={3}>
                      “{d}”
                    </Text>
                  ))}
                </View>
              </PressableScale>
              <View style={styles.actions}>
                <Button
                  label="dismiss"
                  size="sm"
                  variant="secondary"
                  disabled={!!busy}
                  loading={busy === key}
                  style={styles.flexButton}
                  onPress={() => act(r, 'dismiss')}
                />
                <Button
                  label={r.target_type === 'profile' ? 'clear' : 'remove'}
                  size="sm"
                  variant="danger"
                  disabled={!!busy}
                  style={styles.flexButton}
                  onPress={() =>
                    r.target_type === 'profile'
                      ? confirmDestructive(
                          'clear this profile?',
                          'their name and photo are deleted and they have to pick a new username.',
                          'clear',
                          () => act(r, 'remove')
                        )
                      : confirmDestructive(
                          `remove this ${LABEL[r.target_type]}?`,
                          'it and its photos are deleted for everyone, and every report on it closes.',
                          'remove',
                          () => act(r, 'remove')
                        )
                  }
                />
                <Button
                  label="ban"
                  size="sm"
                  variant="danger"
                  disabled={!!busy}
                  style={styles.flexButton}
                  onPress={() =>
                    confirmDestructive(
                      `ban ${r.reported_name.toLowerCase()}?`,
                      r.target_type === 'profile'
                        ? 'this clears their name and photo, signs them out for good and hides everything they posted.'
                        : `this deletes the ${LABEL[r.target_type]}, signs them out for good and hides everything else they posted.`,
                      'ban',
                      () => ban(r)
                    )
                  }
                />
              </View>
            </Card>
          );
        })
      )}
      {bans.length ? (
        <View style={styles.bans}>
          <Text style={styles.muted}>banned</Text>
          {bans.map((b) => (
            <View key={b.user_id} style={styles.banRow}>
              <Text style={[styles.preview, styles.flex]} numberOfLines={1}>
                {b.name.toLowerCase()} · since {shortDate(b.banned_at.slice(0, 10))}
              </Text>
              <Button
                label="lift ban"
                size="sm"
                variant="secondary"
                disabled={!!busy}
                loading={busy === b.user_id}
                onPress={() => unban(b)}
              />
            </View>
          ))}
        </View>
      ) : null}
      <PhotoViewer photo={photo} onClose={() => setPhoto(null)} />
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    gap: space.md,
  },
  card: {
    gap: space.md,
  },
  top: {
    flexDirection: 'row',
    gap: space.md,
  },
  photo: {
    width: 72,
    height: 90,
    borderRadius: radii.sm,
    backgroundColor: c.fill,
  },
  flex: {
    flex: 1,
    gap: 4,
  },
  eyebrow: {
    ...type.eyebrow,
    color: c.danger,
  },
  preview: {
    ...type.body,
    color: c.text,
  },
  muted: {
    ...type.meta,
    color: c.textMuted,
  },
  detail: {
    ...type.meta,
    color: c.textFaint,
    fontStyle: 'italic',
  },
  actions: {
    flexDirection: 'row',
    gap: space.sm,
  },
  flexButton: {
    flex: 1,
  },
  bans: {
    gap: space.sm,
    marginTop: space.lg,
  },
  banRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
}));
