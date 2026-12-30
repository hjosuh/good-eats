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
import { ActivityBell } from '@/components/ActivityBell';
import { RateUs } from '@/components/RateUs';
import { WaitingPlates } from '@/components/WaitingPlates';
import { FirstRunCard } from '@/components/FirstRunCard';
import { InviteFriends } from '@/components/InviteFriends';
import { HowWasIt } from '@/components/HowWasIt';
import { usePlateMenu } from '@/components/PlateMenu';
import { RequestsCard } from '@/components/RequestsCard';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { songPreviewsSupported, useSongFocus } from '@/contexts/SongPreviewContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { gutter, imageFade, motion, radii, space, type } from '@/constants/theme';
import { useSafetySheet } from '@/components/SafetySheet';
import { buzz } from '@/lib/haptics';
import { errorText } from '@/lib/copy';
import { localDate, msUntilTomorrow } from '@/lib/meals';
import { loadFeedSnapshot, saveFeedSnapshot } from '@/lib/feedCache';
import { onPlatePosted } from '@/lib/plateQueue';
import { refreshRequests, useFoodieRequests } from '@/lib/foodieRequests';
import { signPaths } from '@/lib/photos';
import { mostVisible } from '@/lib/songPreview';
import { supabase } from '@/lib/supabase';
import type { Post, PostWithPhotos, ResponseAction, ResponsePreview } from '@/lib/types';
import { signedSource, thumbPath } from '@/lib/imageSource';

const FEED_PAGE = 20;
const STALE_MS = 60_000;

export default function FeedScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user, profile } = useAuth();
  const requests = useFoodieRequests();
  // The calendar day on screen. The feed starts over when the phone's day moves past it.
  const [day, setDay] = useState(() => localDate());
  const dayRef = useRef(day);
  const [loads, setLoads] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [mine, setMine] = useState<PostWithPhotos[]>([]);
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [circlePosted, setCirclePosted] = useState(0);
  const [friendCount, setFriendCount] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ id: string; own: boolean; action?: ResponseAction } | null>(null);
  const viewing = useRef(false);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // Plates that arrived live since the feed last loaded; tapping the pill shows them.
  const [fresh, setFresh] = useState(0);
  const lastLoad = useRef(0);
  const dirty = useRef(true);
  const isFocused = useRef(false);
  const [visibleId, setVisibleId] = useState<string | null>(null);
  const songOwner = useId();
  const focused = useIsFocused();
  const tabSpace = useTabBarSpace();
  const postsRef = useRef<FeedPost[]>([]);
  const listTop = useRef(0);
  const boxes = useRef(new Map<string, { top: number; height: number }>());
  const viewport = useRef({ top: 0, height: 0 });

  const fetched = useRef(false);

  // Shows the last feed from this phone right away while the fresh one loads.
  useEffect(() => {
    if (!user) return;
    loadFeedSnapshot<PostWithPhotos, FeedPost>(user.id, localDate()).then((snap) => {
      if (!snap || fetched.current) return;
      setMine(snap.mine);
      setPosts(snap.posts);
      setFriendCount(snap.friendCount);
      setCirclePosted(snap.circlePosted);
      setLoaded(true);
    });
  }, [user]);

  const load = useCallback(
    async (opts: { more?: boolean } = {}) => {
      if (!user) return;
      const date = localDate();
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
        let circleCount = 0;
        if (myPosts.length) {
          const { data, error: feedError } = await supabase
            .from('posts')
            .select(`*, profiles:profiles!posts_user_id_fkey(*), ${FEED_RESPONSES}`)
            .eq('eaten_on', date)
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
          circleCount = typeof data === 'number' ? data : 0;
          setCirclePosted(circleCount);
        }

        const urls = await signPaths([
          ...myPosts.flatMap((p) => [p.food_path, p.selfie_path, thumbPath(p.food_path)]),
          ...feed.flatMap((p) => [p.food_path, p.selfie_path]),
        ]);
        // Midnight passed while this loaded: it's yesterday's feed now, and today's is on its way.
        if (date !== dayRef.current) return;
        const mineWithPhotos = myPosts.map((p) => ({
          ...p,
          foodUrl: urls.get(p.food_path) ?? null,
          selfieUrl: p.selfie_path ? urls.get(p.selfie_path) ?? null : null,
          foodThumbUrl: urls.get(thumbPath(p.food_path)) ?? null,
        }));
        setMine(mineWithPhotos);
        const withPhotos = feed.map((p) => ({
          ...p,
          foodUrl: urls.get(p.food_path) ?? null,
          selfieUrl: p.selfie_path ? urls.get(p.selfie_path) ?? null : null,
        }));
        setPosts((current) =>
          opts.more ? [...current, ...withPhotos.filter((p) => !current.some((c) => c.id === p.id))] : withPhotos
        );
        if (!opts.more) {
          setFresh(0);
          saveFeedSnapshot<PostWithPhotos, FeedPost>({
            userId: user.id,
            date,
            mine: mineWithPhotos,
            posts: withPhotos,
            friendCount: friendsRes.count ?? 0,
            circlePosted: myPosts.length ? 0 : circleCount,
          });
        }
        fetched.current = true;
        setLoads((n) => n + 1);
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

  /** Loads the feed, first clearing yesterday's if the day has changed. An open plate is left alone until it closes. */
  const refresh = useCallback(async () => {
    const today = localDate();
    if (today !== dayRef.current) {
      dirty.current = true;
      if (viewing.current) return;
      dayRef.current = today;
      setDay(today);
      setMine([]);
      setPosts([]);
      setFresh(0);
      setCirclePosted(0);
      setHasMore(false);
    }
    if (user) refreshRequests(user.id);
    await load();
  }, [load, user]);

  const safety = useSafetySheet(refresh);
  const plateMenu = usePlateMenu({ onEdited: refresh, onDeleted: refresh });

  // Switching tabs doesn't refetch everything: only when something changed, or the feed is a minute old.
  useFocusEffect(
    useCallback(() => {
      isFocused.current = true;
      if (dirty.current || Date.now() - lastLoad.current > STALE_MS) refresh();
      return () => {
        isFocused.current = false;
      };
    }, [refresh])
  );

  // Back from the background, or a plate of yours just went up (perhaps from the offline queue).
  useEffect(() => {
    let wasAway = false;
    const appState = AppState.addEventListener('change', (state) => {
      // A glance at Control Center only makes the app inactive; that's no reason to reload.
      if (state === 'background') wasAway = true;
      if (state !== 'active' || !wasAway) return;
      wasAway = false;
      dirty.current = true;
      if (isFocused.current) refresh();
    });
    const posted = onPlatePosted(() => {
      dirty.current = true;
      refresh();
    });
    return () => {
      appState.remove();
      posted();
    };
  }, [refresh]);

  // Left open past midnight.
  useEffect(() => {
    const timer = setTimeout(() => {
      dirty.current = true;
      if (isFocused.current) refresh();
    }, msUntilTomorrow() + 1000);
    return () => clearTimeout(timer);
  }, [day, refresh]);

  // Live: new plates from your circle today. Realtime only delivers rows you're allowed to read, so this
  // stays quiet until you've posted.
  useEffect(() => {
    if (!user) return;
    let alive = true;
    const channel = supabase
      .channel(`feed:${user.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'posts', filter: `eaten_on=eq.${day}` },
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
      });
    // The connection has to carry this person's sign-in before it joins: signed out, the server refuses the filter.
    supabase.realtime
      .setAuth()
      .catch((err) => console.warn('Could not sign in to live updates:', err))
      .then(() => {
        if (!alive) return;
        channel.subscribe((status, err) => {
          if (status === 'CHANNEL_ERROR') console.warn('Live updates stopped:', err?.message);
        });
      });
    return () => {
      alive = false;
      supabase.removeChannel(channel);
    };
  }, [user, day]);

  const unlocked = mine.length > 0;
  // Your own plates are in the list too, so "no one else" means nothing but yours.
  const alone = !hasMore && posts.every((post) => post.user_id === user?.id);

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
  const myName = profile?.display_name || profile?.username || 'you';

  function openViewer(id: string, own: boolean, action?: ResponseAction) {
    buzz.tick();
    viewing.current = true;
    setViewer({ id, own, action });
  }

  // Stable handlers, so the memoized plates don't re-render on every scroll.
  const safetyRef = useRef(safety);
  safetyRef.current = safety;
  const openFeedPost = useCallback((p: FeedPost, action?: ResponseAction) => {
    buzz.tick();
    viewing.current = true;
    setViewer({ id: p.id, own: false, action });
  }, []);
  const myId = user?.id;
  const openPlateMenu = plateMenu.open;
  const moreFeedPost = useCallback(
    (p: FeedPost) => {
      if (p.user_id === myId) {
        openPlateMenu(p);
        return;
      }
      safetyRef.current.open({
        type: 'post',
        id: p.id,
        userId: p.user_id,
        name: p.profiles?.display_name || p.profiles?.username || 'foodie',
      });
    },
    [myId, openPlateMenu]
  );

  function closeViewer() {
    viewing.current = false;
    setViewer(null);
    // Picks up comments and reactions added in the viewer for the cards' previews.
    refresh();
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
            await refresh();
            setRefreshing(false);
          }}
        />
      }
    >
      <View style={styles.header}>
        <BrandMark size={26} />
        <ActivityBell />
      </View>

      <RateUs />
      <WaitingPlates />
      <RequestsCard onAccepted={refresh} />
      <HowWasIt reload={loads} />
      {loaded ? <FirstRunCard posted={unlocked} foodies={friendCount} asked={requests.length > 0} /> : null}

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
                      source={p.foodThumbUrl || p.foodUrl ? signedSource((p.foodThumbUrl || p.foodUrl)!) : null}
                      style={styles.thumbImage}
                      contentFit="cover"
                      transition={imageFade(150)}
                    />
                  </PressableScale>
                ))}
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel="post another meal"
                  pressedScale={0.94}
                  onPress={openCamera}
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
                accessibilityLabel="post to unlock today’s feed"
                pressedScale={0.985}
                onPress={openCamera}
                style={styles.locked}
              >
                <View style={styles.lockBadge}>
                  <Icon ios="lock.fill" md="lock" color={colors.accent} size={20} />
                </View>
                <Text style={styles.lockedTitle}>post to see today’s feed</Text>
                <Text style={styles.lockedMeta}>
                  {circlePosted > 0
                    ? `${circlePosted} ${circlePosted === 1 ? 'foodie has' : 'foodies have'} posted`
                    : 'your circle sees it when you do'}
                </Text>
                <Button label="open camera" onPress={openCamera} style={styles.lockedButton} />
              </PressableScale>
            </Animated.View>
          )}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          {unlocked && fresh > 0 ? (
            <Animated.View entering={FadeInDown.duration(motion.enter)} style={styles.freshWrap}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={`show ${fresh} new ${fresh === 1 ? 'plate' : 'plates'}`}
                pressedScale={0.95}
                onPress={() => {
                  buzz.tick();
                  refresh();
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
                    onOpen={openFeedPost}
                    onMore={moreFeedPost}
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

          {friendCount === 0 && requests.length === 0 && (!unlocked || alone) ? (
            <Animated.View entering={FadeIn.duration(motion.enter)} style={styles.inviteWrap}>
              <InviteFriends username={profile?.username} />
            </Animated.View>
          ) : null}

          {unlocked && alone ? (
            <Animated.View entering={FadeIn.duration(motion.enter)} style={styles.empty}>
              <Text style={styles.emptyText}>
                {friendCount === 0 ? 'no one in your circle yet' : 'no one else has posted yet'}
              </Text>
              <Button
                variant="plain"
                size="sm"
                label={friendCount === 0 ? 'find foodies' : 'nudge someone'}
                onPress={() => router.push('/(tabs)/manage')}
              />
            </Animated.View>
          ) : null}
        </>
      )}

      <PostViewer posts={viewer?.own ? mine : posts} startId={viewer?.id ?? null} startAction={viewer?.action}
        authorName={viewer?.own ? myName : undefined} authorAvatar={profile?.avatar_url}
        onClose={closeViewer} onChanged={refresh} onHidden={closeViewer} />
      {safety.sheet}
      {plateMenu.sheet}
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
          <Bone aspect={4 / 5} r={radii.md} />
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
    gap: 3,
  },
  thumbWrap: {
    width: 60,
    height: 75,
    borderRadius: radii.photo,
    overflow: 'hidden',
    backgroundColor: c.fill,
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  addThumb: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.card,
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
    borderRadius: radii.md,
    backgroundColor: c.card,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    padding: space.xl + 8,
  },
  lockBadge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: c.accentSoft,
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
  inviteWrap: {
    paddingHorizontal: gutter,
    marginTop: space.lg,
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
