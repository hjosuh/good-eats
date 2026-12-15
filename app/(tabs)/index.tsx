import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AppState, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useFocusEffect, useIsFocused } from 'expo-router';
import Animated, { FadeIn, FadeInDown, FadeOut } from 'react-native-reanimated';
import { PostViewer } from '@/components/PostViewer';
import { FEED_COMMENT_PREVIEW, FEED_RESPONSES, PostItem, type FeedPost } from '@/components/PostItem';
import { BrandMark } from '@/components/ui/BrandMark';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen, useTabBarSpace } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { ActivityBell } from '@/components/ActivityBell';
import { WaitingPlates } from '@/components/WaitingPlates';
import { FirstRunCard } from '@/components/FirstRunCard';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { songPreviewsSupported, useSongFocus } from '@/contexts/SongPreviewContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { gutter, imageFade, motion, radii, space, type } from '@/constants/theme';
import { useSafetySheet } from '@/components/SafetySheet';
import { buzz } from '@/lib/haptics';
import { errorText } from '@/lib/copy';
import { addDays, localDate } from '@/lib/meals';
import { onPlatePosted } from '@/lib/plateQueue';
import { signPaths } from '@/lib/photos';
import { mostVisible } from '@/lib/songPreview';
import { supabase } from '@/lib/supabase';
import type { Post, PostWithPhotos, ResponseAction, ResponsePreview } from '@/lib/types';

const FEED_PAGE = 20;
const STALE_MS = 60_000;

export default function FeedScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user, profile } = useAuth();
  const [loaded, setLoaded] = useState(false);
  const [mine, setMine] = useState<PostWithPhotos[]>([]);
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [circlePosted, setCirclePosted] = useState(0);
  const [friendCount, setFriendCount] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ id: string; own: boolean; action?: ResponseAction } | null>(null);
  const [day, setDay] = useState<'today' | 'yesterday'>('today');
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // Plates that arrived live since the feed last loaded; tapping the pill shows them.
  const [fresh, setFresh] = useState(0);
  const lastLoad = useRef(0);
  const dirty = useRef(true);
  const dayRef = useRef(day);
  dayRef.current = day;
  const [visibleId, setVisibleId] = useState<string | null>(null);
  const songOwner = useId();
  const focused = useIsFocused();
  const tabSpace = useTabBarSpace();
  const postsRef = useRef<FeedPost[]>([]);
  const listTop = useRef(0);
  const boxes = useRef(new Map<string, { top: number; height: number }>());
  const viewport = useRef({ top: 0, height: 0 });

  const load = useCallback(
    async (opts: { more?: boolean } = {}) => {
      if (!user) return;
      const today = localDate();
      const date = dayRef.current === 'today' ? today : addDays(today, -1);
      const offset = opts.more ? postsRef.current.length : 0;
      try {
        const [mineRes, friendsRes] = await Promise.all([
          supabase
            .from('posts')
            .select('*')
            .eq('user_id', user.id)
            .eq('eaten_on', date)
            .order('created_at', { ascending: false })
            .returns<Post[]>(),
          supabase
            .from('friendships')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'accepted')
            .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`),
        ]);
        if (mineRes.error) throw mineRes.error;
        const myPosts = mineRes.data ?? [];
        setFriendCount(friendsRes.count ?? 0);

        let feed: (Post & ResponsePreview)[] = [];
        if (myPosts.length) {
          const { data, error: feedError } = await supabase
            .from('posts')
            .select(`*, profiles:profiles!posts_user_id_fkey(*), ${FEED_RESPONSES}`)
            .eq('eaten_on', date)
            .neq('user_id', user.id)
            .order('created_at', { ascending: false })
            .order('id', { ascending: false })
            .order('created_at', { referencedTable: 'latest_comments', ascending: false })
            .order('id', { referencedTable: 'latest_comments', ascending: false })
            .limit(FEED_COMMENT_PREVIEW, { referencedTable: 'latest_comments' })
            .range(offset, offset + FEED_PAGE - 1)
            .returns<(Post & ResponsePreview)[]>();
          if (feedError) throw feedError;
          feed = data;
          setHasMore(data.length === FEED_PAGE);
        } else {
          setHasMore(false);
          const { data } = await supabase.rpc('circle_posted_today', { d: date });
          setCirclePosted(typeof data === 'number' ? data : 0);
        }

        const urls = await signPaths([
          ...myPosts.flatMap((p) => [p.food_path, p.selfie_path]),
          ...feed.flatMap((p) => [p.food_path, p.selfie_path]),
        ]);
        setMine(
          myPosts.map((p) => ({
            ...p,
            foodUrl: urls.get(p.food_path) ?? null,
            selfieUrl: p.selfie_path ? urls.get(p.selfie_path) ?? null : null,
          }))
        );
        const withPhotos = feed.map((p) => ({
          ...p,
          foodUrl: urls.get(p.food_path) ?? null,
          selfieUrl: p.selfie_path ? urls.get(p.selfie_path) ?? null : null,
        }));
        setPosts((current) =>
          opts.more ? [...current, ...withPhotos.filter((p) => !current.some((c) => c.id === p.id))] : withPhotos
        );
        if (!opts.more) setFresh(0);
        lastLoad.current = Date.now();
        dirty.current = false;
        setError(null);
      } catch (err) {
        setError(errorText(err, 'could not load the feed.'));
      } finally {
        setLoaded(true);
      }
    },
    [user]
  );

  const safety = useSafetySheet(() => load());

  // Switching tabs doesn't refetch everything: only when something changed, or the feed is a minute old.
  useFocusEffect(
    useCallback(() => {
      if (dirty.current || Date.now() - lastLoad.current > STALE_MS) load();
    }, [load])
  );

  const shownDay = useRef(day);
  useEffect(() => {
    if (shownDay.current === day) return;
    shownDay.current = day;
    setLoaded(false);
    setPosts([]);
    setMine([]);
    setFresh(0);
    load();
  }, [day, load]);

  // Back from the background, or a plate of yours just went up (perhaps from the offline queue).
  useEffect(() => {
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') dirty.current = true;
    });
    const posted = onPlatePosted(() => {
      dirty.current = true;
      load();
    });
    return () => {
      appState.remove();
      posted();
    };
  }, [load]);

  // Live: new plates from your circle today. Realtime only delivers rows you're allowed to read, so this
  // stays quiet until you've posted.
  useEffect(() => {
    if (!user || day !== 'today') return;
    const today = localDate();
    const channel = supabase
      .channel(`feed:${user.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'posts', filter: `eaten_on=eq.${today}` },
        (payload) => {
          const row = payload.new as Partial<Post>;
          if (!row.user_id || row.user_id === user.id) return;
          if (postsRef.current.some((p) => p.id === row.id)) return;
          dirty.current = true;
          setFresh((n) => n + 1);
        }
      )
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'post_comments' }, () => {
        dirty.current = true;
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'post_reactions' }, () => {
        dirty.current = true;
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, day]);

  const unlocked = mine.length > 0;
  const yesterday = day === 'yesterday';

  // The post filling the screen gets its song played.
  const pickVisible = useCallback(() => {
    if (!songPreviewsSupported) return;
    const items = postsRef.current.flatMap((post) => {
      const box = boxes.current.get(post.id);
      return box ? [{ key: post.id, top: listTop.current + box.top, height: box.height }] : [];
    });
    setVisibleId(mostVisible(items, viewport.current.top, Math.max(0, viewport.current.height - tabSpace)));
  }, [tabSpace]);

  useEffect(() => {
    postsRef.current = posts;
    pickVisible();
  }, [posts, pickVisible]);

  const visibleSong = posts.find((post) => post.id === visibleId)?.apple_music_url;
  useSongFocus(songOwner, visibleSong, focused && unlocked);
  const openCamera = () => router.push('/capture');
  const openYesterday = () =>
    router.push({ pathname: '/capture', params: { date: addDays(localDate(), -1) } });
  const myName = profile?.display_name || profile?.username || 'you';

  function openViewer(id: string, own: boolean, action?: ResponseAction) {
    buzz.tick();
    setViewer({ id, own, action });
  }

  function closeViewer() {
    setViewer(null);
    // Picks up comments and reactions added in the viewer for the cards' previews.
    load();
  }

  return (
    <Screen
      scroll
      tabbed
      flush
      contentStyle={styles.content}
      onScroll={
        songPreviewsSupported
          ? (event) => {
              viewport.current.top = event.nativeEvent.contentOffset.y;
              pickVisible();
            }
          : undefined
      }
      onLayout={
        songPreviewsSupported
          ? (event) => {
              viewport.current.height = event.nativeEvent.layout.height;
              pickVisible();
            }
          : undefined
      }
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.textMuted}
          onRefresh={async () => {
            setRefreshing(true);
            dirty.current = true;
            await load();
            setRefreshing(false);
          }}
        />
      }
    >
      <View style={styles.header}>
        <BrandMark size={26} />
        <ActivityBell />
      </View>

      <View style={styles.dayRow}>
        <Segmented
          options={[
            { value: 'today', label: 'today' },
            { value: 'yesterday', label: 'yesterday' },
          ]}
          value={day}
          onChange={setDay}
        />
      </View>

      {day === 'today' ? <WaitingPlates /> : null}
      {day === 'today' && loaded ? <FirstRunCard posted={unlocked} foodies={friendCount} /> : null}

      {!loaded ? (
        <FeedSkeleton />
      ) : (
        <>
          {unlocked ? (
            <Animated.View entering={FadeIn.duration(motion.enter)}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
                {mine.map((p) => (
                  <PressableScale
                    key={p.id}
                    accessibilityRole="button"
                    accessibilityLabel="view your meal"
                    pressedScale={0.94}
                    onPress={() => openViewer(p.id, true)}
                    style={styles.thumbWrap}
                  >
                    <Image
                      source={p.foodUrl ? { uri: p.foodUrl } : null}
                      style={styles.thumbImage}
                      contentFit="cover"
                      transition={imageFade(150)}
                    />
                  </PressableScale>
                ))}
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={yesterday ? 'add another plate for yesterday' : 'post another meal'}
                  pressedScale={0.94}
                  onPress={yesterday ? openYesterday : openCamera}
                  style={[styles.thumbWrap, styles.addThumb]}
                >
                  <Icon ios="plus" md="add" color={colors.textMuted} size={20} />
                </PressableScale>
              </ScrollView>
              <View style={styles.rule} />
            </Animated.View>
          ) : (
            <Animated.View exiting={FadeOut.duration(motion.exit)} style={styles.lockedWrap}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={yesterday ? 'add a plate for yesterday to see it' : 'post to unlock today’s feed'}
                pressedScale={0.985}
                onPress={yesterday ? openYesterday : openCamera}
                style={styles.locked}
              >
                <View style={styles.lockBadge}>
                  <Icon ios="lock.fill" md="lock" color={colors.textMuted} size={20} />
                </View>
                <Text style={styles.lockedTitle}>
                  {yesterday ? 'you didn’t post yesterday' : 'post to see today’s feed'}
                </Text>
                <Text style={styles.lockedMeta}>
                  {circlePosted > 0
                    ? `${circlePosted} ${circlePosted === 1 ? 'foodie' : 'foodies'} posted${yesterday ? ' yesterday' : ''}`
                    : yesterday
                      ? 'add what you ate to see your circle’s plates'
                      : 'your circle sees it when you do'}
                </Text>
                <Button
                  label={yesterday ? 'add a plate for yesterday' : 'open camera'}
                  onPress={yesterday ? openYesterday : openCamera}
                  style={styles.lockedButton}
                />
              </PressableScale>
            </Animated.View>
          )}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          {unlocked && posts.length === 0 ? (
            <Animated.View entering={FadeIn.duration(motion.enter)} style={styles.empty}>
              <Text style={styles.emptyText}>
                {friendCount === 0
                  ? 'no one in your circle yet'
                  : yesterday
                    ? 'no one else posted yesterday'
                    : 'no one else has posted yet'}
              </Text>
              <Button
                variant="plain"
                size="sm"
                label={friendCount === 0 ? 'find foodies' : 'nudge someone'}
                onPress={() => router.push('/(tabs)/manage')}
              />
            </Animated.View>
          ) : null}

          {unlocked && fresh > 0 ? (
            <Animated.View entering={FadeInDown.duration(motion.enter)} style={styles.freshWrap}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={`show ${fresh} new ${fresh === 1 ? 'plate' : 'plates'}`}
                pressedScale={0.95}
                onPress={() => {
                  buzz.tick();
                  load();
                }}
                style={styles.freshPill}
              >
                <Icon ios="arrow.up" md="arrow_upward" size={13} color={colors.onAccent} />
                <Text style={styles.freshText}>
                  {fresh} new {fresh === 1 ? 'plate' : 'plates'}
                </Text>
              </PressableScale>
            </Animated.View>
          ) : null}

          {unlocked && posts.length > 0 ? (
            <View
              style={styles.feedList}
              onLayout={(event) => {
                listTop.current = event.nativeEvent.layout.y;
                pickVisible();
              }}
            >
              {posts.map((post, i) => (
                <Animated.View
                  key={post.id}
                  entering={FadeInDown.duration(motion.enter).delay(Math.min(i, 6) * 45)}
                  onLayout={(event) => {
                    const { y, height } = event.nativeEvent.layout;
                    boxes.current.set(post.id, { top: y, height });
                    pickVisible();
                  }}
                >
                  <PostItem
                    post={post}
                    onOpen={(p, action) => openViewer(p.id, false, action)}
                    onMore={(p) =>
                      safety.open({
                        type: 'post',
                        id: p.id,
                        userId: p.user_id,
                        name: p.profiles?.display_name || p.profiles?.username || 'foodie',
                      })
                    }
                  />
                </Animated.View>
              ))}
              {hasMore ? (
                <Button
                  label="load more plates"
                  variant="secondary"
                  size="sm"
                  loading={loadingMore}
                  style={styles.more}
                  onPress={async () => {
                    setLoadingMore(true);
                    await load({ more: true });
                    setLoadingMore(false);
                  }}
                />
              ) : null}
            </View>
          ) : null}
        </>
      )}

      <PostViewer posts={viewer?.own ? mine : posts} startId={viewer?.id ?? null} startAction={viewer?.action}
        authorName={viewer?.own ? myName : undefined} authorAvatar={profile?.avatar_url}
        onClose={closeViewer} onChanged={() => load()} onHidden={() => {
          closeViewer();
          load();
        }} />
      {safety.sheet}
    </Screen>
  );
}

/** Mirrors `PostItem` (avatar, name, time, 4:5 photo, caption) so the page settles without a jump. */
function FeedSkeleton() {
  const styles = useStyles();
  return (
    <Skeleton style={styles.feedList}>
      {[112, 84].map((nameWidth, index) => (
        <View key={index} style={styles.skeletonPost}>
          <View style={styles.skeletonHeader}>
            <Bone w={34} h={34} r={17} />
            <Bone w={nameWidth} h={11} />
            <Bone w={40} h={9} style={styles.skeletonMeta} />
          </View>
          <Bone aspect={4 / 5} r={radii.xl} />
          <Bone w={index ? '46%' : '64%'} h={11} />
        </View>
      ))}
    </Skeleton>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    paddingTop: space.sm,
  },
  header: {
    paddingHorizontal: gutter,
    paddingTop: space.xs,
    paddingBottom: space.lg,
    minHeight: 40 + space.xs + space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  skeletonPost: {
    paddingHorizontal: gutter,
    gap: space.md,
  },
  skeletonHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
  },
  skeletonMeta: {
    marginLeft: 'auto',
  },
  strip: {
    paddingHorizontal: gutter,
    gap: space.sm + 2,
  },
  thumbWrap: {
    width: 60,
    height: 75,
    borderRadius: radii.md,
    overflow: 'hidden',
    backgroundColor: c.fill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  addThumb: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: c.hairline,
    backgroundColor: 'transparent',
  },
  dayRow: {
    paddingHorizontal: gutter,
    marginBottom: space.lg,
  },
  freshWrap: {
    alignItems: 'center',
    marginTop: -space.md,
    marginBottom: space.lg,
  },
  freshPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    paddingVertical: 7,
    borderRadius: radii.pill,
    backgroundColor: c.accent,
  },
  freshText: {
    ...type.label,
    color: c.onAccent,
  },
  more: {
    alignSelf: 'center',
  },
  rule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: c.hairline,
    marginTop: space.lg + 4,
    marginBottom: space.xl,
  },
  feedList: {
    gap: space.xl + 8,
  },
  lockedWrap: {
    paddingHorizontal: gutter,
    paddingTop: space.xs,
  },
  locked: {
    aspectRatio: 4 / 5,
    borderRadius: radii.xl,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    padding: space.xl + 8,
  },
  lockBadge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: c.fill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.xs,
  },
  lockedTitle: {
    ...type.title,
    color: c.text,
    textAlign: 'center',
  },
  lockedMeta: {
    ...type.meta,
    color: c.textMuted,
    textAlign: 'center',
  },
  lockedButton: {
    marginTop: space.lg,
    width: '100%',
    maxWidth: 240,
  },
  empty: {
    alignItems: 'center',
    gap: space.xs,
    paddingTop: space.xl,
  },
  emptyText: {
    ...type.body,
    color: c.textMuted,
  },
  error: {
    ...type.meta,
    color: c.danger,
    paddingHorizontal: gutter,
    marginBottom: space.md,
  },
}));
