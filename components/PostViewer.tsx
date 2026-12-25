import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  StyleSheet,
  Text,
  View,
  type HostInstance,
  type ListViewToken,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { MealPhoto } from '@/components/MealPhoto';
import { AteWith } from '@/components/AteWith';
import { PostMetadata } from '@/components/PostMetadata';
import { usePlateMenu } from '@/components/PlateMenu';
import { PostResponses } from '@/components/PostResponses';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { SwipeBack } from '@/components/ui/SwipeBack';
import { useSafetySheet } from '@/components/SafetySheet';
import { useAuth } from '@/contexts/AuthContext';
import { useSongFocus } from '@/contexts/SongPreviewContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { gutter, maxContentWidth, space, type } from '@/constants/theme';
import { useHoldUpdates } from '@/lib/appUpdates';
import { confirmDestructive } from '@/lib/confirm';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import { clockTime, plateMeal } from '@/lib/meals';
import { leavePlateTag } from '@/lib/plates';
import { prefetchPhotos } from '@/lib/prefetchPhotos';
import { revealDelta } from '@/lib/reveal';
import type { Post, PostWithPhotos, ResponseAction } from '@/lib/types';

/** How many plates past the one on screen have their photos loaded ahead. */
const PLATES_AHEAD = 3;

export function PostViewer({
  posts,
  startId,
  startAction,
  authorName,
  authorAvatar,
  onClose,
  onHidden,
  onChanged,
  onLoadMore,
  loadingMore,
  error,
}: {
  posts: PostWithPhotos[];
  startId: string | null;
  /** Opens the first plate ready to react or comment. */
  startAction?: ResponseAction | null;
  authorName?: string;
  authorAvatar?: string | null;
  onClose: () => void;
  /** After reporting or blocking someone here, so the caller can refetch what's still visible. */
  onHidden?: () => void;
  /** After you edit or delete one of your own plates here, so the caller can refetch. */
  onChanged?: () => void;
  onLoadMore?: () => void;
  loadingMore?: boolean;
  error?: string | null;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  // Someone might be partway through a comment or a reaction selfie here.
  useHoldUpdates(true);
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<PostWithPhotos>>(null);
  const offsetRef = useRef(0);
  const keyboardTop = useRef<number | null>(null);
  const pending = useRef<{ target: HostInstance; at: number } | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const songOwner = useId();
  const { user } = useAuth();
  const safety = useSafetySheet(() => onHidden?.());
  // Saved edits show right away, before the caller's refetch lands.
  const [edits, setEdits] = useState<Record<string, Partial<Post>>>({});
  const plateMenu = usePlateMenu({
    onEdited: (saved) => {
      setEdits((current) => ({ ...current, [saved.id]: { ...current[saved.id], ...saved } }));
      onChanged?.();
    },
    onDeleted: () => {
      onChanged?.();
      onClose();
    },
  });
  const plates = useMemo(
    () => posts.map((post) => (edits[post.id] ? { ...post, ...edits[post.id], profiles: post.profiles } : post)),
    [posts, edits]
  );
  // Plates with a comment or reaction not sent yet; swiping back waits until there are none.
  const [drafts, setDrafts] = useState<string[]>([]);
  const onDraft = useCallback((postId: string, drafting: boolean) => {
    setDrafts((current) => [...current.filter((id) => id !== postId), ...(drafting ? [postId] : [])]);
  }, []);
  const [visibleId, setVisibleId] = useState<string | null>(startId);
  const onViewable = useRef(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const first = viewableItems.find((token) => token.isViewable);
    if (first) setVisibleId((first.item as PostWithPhotos).id);
  }).current;
  const viewability = useRef({ viewAreaCoveragePercentThreshold: 50 }).current;

  useEffect(() => {
    offsetRef.current = 0;
    setVisibleId(startId);
    // The caller has refetched by the next opening, and may have edited the plate elsewhere since.
    setEdits({});
  }, [startId]);

  /** Takes you off a plate a foodie tagged you on; it shows at once and leaves your calendar on the next load. */
  function leaveTag(post: Post) {
    const me = user?.id;
    if (!me) return;
    buzz.tick();
    confirmDestructive(
      'take yourself off this plate?',
      'your name comes off it and it leaves your calendar. the plate itself stays.',
      'remove me',
      async () => {
        try {
          await leavePlateTag(post.id, me);
          buzz.success();
          setEdits((current) => ({
            ...current,
            [post.id]: { ...current[post.id], tags: (post.tags ?? []).filter((tag) => tag.user_id !== me) },
          }));
          onChanged?.();
        } catch (err) {
          buzz.error();
          Alert.alert('could not remove you', errorText(err, 'please try again.'));
        }
      }
    );
  }

  const open = !!startId && plates.some((post) => post.id === startId);
  useSongFocus(songOwner, plates.find((post) => post.id === visibleId)?.apple_music_url, open);

  // The next plates' photos load while you look at this one, so they're there when you scroll.
  useEffect(() => {
    if (!open) return;
    const at = plates.findIndex((post) => post.id === visibleId);
    if (at < 0) return;
    prefetchPhotos(plates.slice(at + 1, at + 1 + PLATES_AHEAD).flatMap((post) => [post.foodUrl, post.selfieUrl]));
  }, [open, plates, visibleId]);

  const scrollIntoView = useCallback((target: HostInstance) => {
    const viewport = listRef.current?.getNativeScrollRef();
    if (!viewport) return;
    viewport.measureInWindow((_x, viewTop, _w, viewHeight) => {
      target.measureInWindow((_tx, top, _tw, height) => {
        if (!height) return;
        const bottom = Math.min(viewTop + viewHeight, keyboardTop.current ?? Infinity);
        const delta = revealDelta({ top, bottom: top + height }, { top: viewTop, bottom });
        if (delta) {
          listRef.current?.scrollToOffset({
            offset: Math.max(0, offsetRef.current + delta),
            animated: true,
          });
        }
      });
    });
  }, []);

  // The list only has room to scroll once the keyboard padding has shrunk it, so passes are
  // repeated: a quick one for layout changes and a late one that settles after the keyboard.
  const revealAfter = useCallback(
    (target: HostInstance, delays: number[]) => {
      timers.current.forEach(clearTimeout);
      timers.current = delays.map((delay) => setTimeout(() => scrollIntoView(target), delay));
    },
    [scrollIntoView]
  );

  const reveal = useCallback(
    (target: HostInstance | null) => {
      if (!target) return;
      pending.current = { target, at: Date.now() };
      revealAfter(target, [0, 400]);
    },
    [revealAfter]
  );

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (event) => {
      keyboardTop.current = event.endCoordinates.screenY;
      const request = pending.current;
      if (request && Date.now() - request.at < 2000) revealAfter(request.target, [60, 360]);
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      keyboardTop.current = null;
      pending.current = null;
    });
    return () => {
      show.remove();
      hide.remove();
      timers.current.forEach(clearTimeout);
    };
  }, [revealAfter]);

  /** Leaves by the X, Android's back button or a link to someone or somewhere, asking first if a comment or reaction isn't sent. */
  function leave(then?: () => void) {
    const go = () => {
      onClose();
      then?.();
    };
    if (!drafts.length) go();
    else confirmDestructive('leave without sending?', 'your comment or reaction hasn’t been sent yet.', 'leave', go);
  }

  if (!startId) return null;
  const start = plates.findIndex((post) => post.id === startId);
  if (start < 0) return null;
  const sliced = plates.slice(start);

  return (
    <Modal visible transparent animationType="slide" onRequestClose={() => leave()}>
      <SwipeBack enabled={!drafts.length} onBack={onClose}>
        <KeyboardAvoidingView
          style={[styles.root, { paddingTop: Math.max(insets.top, 10) }]}
          behavior="padding"
        >
          <View style={styles.topBarWrap}>
            <View style={styles.topBar}>
              <Text style={styles.title}>plates</Text>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel="close plates"
                pressedScale={0.92}
                onPress={() => leave()}
                style={styles.closeBtn}
              >
                <Icon ios="xmark" md="close" color={colors.text} size={17} />
              </PressableScale>
            </View>
          </View>

          <FlatList
            ref={listRef}
            key={startId}
            data={sliced}
            keyExtractor={(post) => post.id}
            initialNumToRender={1}
            maxToRenderPerBatch={2}
            windowSize={3}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            onScroll={(event) => {
              offsetRef.current = event.nativeEvent.contentOffset.y;
            }}
            onViewableItemsChanged={onViewable}
            viewabilityConfig={viewability}
            scrollEventThrottle={16}
            contentContainerStyle={[styles.list, { paddingBottom: Math.max(insets.bottom, 24) + 12 }]}
            renderItem={({ item: post, index }) => {
              // The caller's name and photo are for its own plates; a plate you were tagged in keeps its author.
              const useAuthor = !!authorName && (!post.profiles || post.user_id === user?.id);
              const name = (useAuthor && authorName) || post.profiles?.display_name || post.profiles?.username || 'foodie';
              const avatar = useAuthor ? authorAvatar : post.profiles?.avatar_url;
              const date = new Date(`${post.eaten_on}T12:00:00`).toLocaleDateString([], {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              });
              const hasNoteOrMeta = !!(post.caption || post.dish || post.location_name || post.apple_music_url);
              const theirs = !!user && post.user_id !== user.id;
              const mine = !!user && post.user_id === user.id;

              return (
                <View style={[styles.post, index > 0 && styles.postDivider]}>
                  <View style={styles.author}>
                    <PressableScale
                      accessibilityRole={theirs ? 'link' : undefined}
                      accessibilityLabel={theirs ? `open ${name.toLowerCase()}'s profile` : undefined}
                      disabled={!theirs}
                      pressedScale={0.98}
                      onPress={() => {
                        buzz.tick();
                        leave(() => router.push({ pathname: '/foodie/[id]', params: { id: post.user_id } }));
                      }}
                      style={styles.authorLink}
                    >
                      <Avatar name={name} path={avatar} size={36} />
                      <View style={styles.authorText}>
                        <Text style={styles.name} numberOfLines={1}>
                          {name.toLowerCase()}
                        </Text>
                        <Text style={styles.meta}>
                          {plateMeal(post)} · {date.toLowerCase()} ·{' '}
                          {post.backdated ? 'added late' : clockTime(post.created_at)}
                        </Text>
                      </View>
                    </PressableScale>
                    {theirs ? (
                      <PressableScale
                        accessibilityRole="button"
                        accessibilityLabel={`report or block ${name.toLowerCase()}`}
                        hitSlop={10}
                        pressedScale={0.9}
                        onPress={() => safety.open({ type: 'post', id: post.id, userId: post.user_id, name })}
                      >
                        <Icon ios="ellipsis" md="more_horiz" size={18} color={colors.textMuted} />
                      </PressableScale>
                    ) : mine ? (
                      <PressableScale
                        accessibilityRole="button"
                        accessibilityLabel="plate options"
                        hitSlop={10}
                        pressedScale={0.9}
                        onPress={() => plateMenu.open(post)}
                      >
                        <Icon ios="ellipsis" md="more_horiz" size={18} color={colors.textMuted} />
                      </PressableScale>
                    ) : null}
                  </View>

                  <MealPhoto food={post.foodUrl} selfie={post.selfieUrl} />
                  {!post.foodUrl ? <Text style={styles.meta}>photo unavailable.</Text> : null}

                  {hasNoteOrMeta || post.tags?.length ? (
                    <View style={styles.detailsGroup}>
                      {post.caption ? <Text style={styles.caption}>{post.caption}</Text> : null}
                      <AteWith
                        tags={post.tags}
                        onLeave={leave}
                        onRemoveSelf={post.user_id !== user?.id ? () => leaveTag(post) : undefined}
                      />
                      <PostMetadata post={post} onLeave={leave} />
                    </View>
                  ) : null}

                  <PostResponses
                    postId={post.id}
                    ownerId={post.user_id}
                    onReveal={reveal}
                    onDraft={onDraft}
                    onLeave={leave}
                    startAction={index === 0 ? (startAction ?? undefined) : undefined}
                  />
                </View>
              );
            }}
            ListFooterComponent={
              error || onLoadMore ? (
                <View style={styles.footer}>
                  {error ? (
                    <Text accessibilityRole="alert" style={styles.error}>
                      {error}
                    </Text>
                  ) : null}
                  {onLoadMore ? (
                    <Button
                      label="load older plates"
                      variant="secondary"
                      size="sm"
                      loading={loadingMore}
                      onPress={onLoadMore}
                    />
                  ) : null}
                </View>
              ) : undefined
            }
          />
        </KeyboardAvoidingView>
      </SwipeBack>
      {safety.sheet}
      {plateMenu.sheet}
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  root: {
    flex: 1,
    backgroundColor: c.bg,
  },
  topBarWrap: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.hairline,
  },
  topBar: {
    width: '100%',
    maxWidth: maxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: gutter,
    paddingVertical: space.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    ...type.title,
    color: c.text,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: c.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    width: '100%',
    maxWidth: maxContentWidth,
    alignSelf: 'center',
  },
  post: {
    paddingHorizontal: gutter,
    paddingVertical: space.xl,
    gap: space.md,
  },
  postDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  author: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
  },
  authorLink: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
  },
  authorText: {
    flex: 1,
    gap: 1,
  },
  name: {
    ...type.name,
    color: c.text,
  },
  meta: {
    ...type.meta,
    color: c.textMuted,
  },
  detailsGroup: {
    gap: space.sm,
    paddingHorizontal: 2,
  },
  caption: {
    ...type.body,
    fontSize: 16,
    color: c.text,
  },
  footer: {
    paddingHorizontal: gutter,
    paddingVertical: space.md,
    gap: space.md,
  },
  error: {
    ...type.meta,
    color: c.danger,
  },
}));
