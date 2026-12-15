import { useCallback, useEffect, useId, useRef, useState } from 'react';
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
import { OwnPlateSheet } from '@/components/OwnPlateSheet';
import { AteWith } from '@/components/AteWith';
import { PostMetadata } from '@/components/PostMetadata';
import { PostResponses } from '@/components/PostResponses';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { useSafetySheet } from '@/components/SafetySheet';
import { useAuth } from '@/contexts/AuthContext';
import { songPreviewsSupported, useSongFocus } from '@/contexts/SongPreviewContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { gutter, maxContentWidth, space, type } from '@/constants/theme';
import { confirmDestructive } from '@/lib/confirm';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import { clockTime, plateMeal } from '@/lib/meals';
import { leavePlateTag } from '@/lib/plates';
import { revealDelta } from '@/lib/reveal';
import type { Post, PostWithPhotos, ResponseAction } from '@/lib/types';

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
  /** After you edit or delete one of your own plates here, so the caller can refetch in the background. */
  onChanged?: () => void;
  onLoadMore?: () => void;
  loadingMore?: boolean;
  error?: string | null;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<PostWithPhotos>>(null);
  const offsetRef = useRef(0);
  const keyboardTop = useRef<number | null>(null);
  const pending = useRef<{ target: HostInstance; at: number } | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const songOwner = useId();
  const { user } = useAuth();
  const safety = useSafetySheet(() => onHidden?.());
  const [visibleId, setVisibleId] = useState<string | null>(startId);
  const [editing, setEditing] = useState<Post | null>(null);
  // Edits and deletes show at once, before the caller's refetch lands.
  const [patches, setPatches] = useState<Record<string, Partial<Post>>>({});
  const [deleted, setDeleted] = useState<Set<string>>(() => new Set());
  const onViewable = useRef(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const first = viewableItems.find((token) => token.isViewable);
    if (first) setVisibleId((first.item as PostWithPhotos).id);
  }).current;
  const viewability = useRef({ viewAreaCoveragePercentThreshold: 50 }).current;

  useEffect(() => {
    offsetRef.current = 0;
    setVisibleId(startId);
    if (!startId) {
      setPatches({});
      setDeleted(new Set());
    }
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
          setPatches((current) => ({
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

  const open = !!startId && posts.some((post) => post.id === startId);
  useSongFocus(songOwner, posts.find((post) => post.id === visibleId)?.apple_music_url, open);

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

  if (!startId) return null;
  const shown = posts
    .filter((post) => !deleted.has(post.id))
    .map((post) => (patches[post.id] ? { ...post, ...patches[post.id] } : post));
  const start = shown.findIndex((post) => post.id === startId);
  if (start < 0) return null;
  const sliced = shown.slice(start);

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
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
              onPress={onClose}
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
          onViewableItemsChanged={songPreviewsSupported ? onViewable : undefined}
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
            const hasNoteOrMeta = !!(post.caption || post.location_name || post.apple_music_url);
            const theirs = !!user && post.user_id !== user.id;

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
                      onClose();
                      router.push({ pathname: '/foodie/[id]', params: { id: post.user_id } });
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
                  ) : user && post.user_id === user.id ? (
                    <PressableScale
                      accessibilityRole="button"
                      accessibilityLabel="edit or delete your plate"
                      hitSlop={10}
                      pressedScale={0.9}
                      onPress={() => {
                        buzz.tick();
                        setEditing(post);
                      }}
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
                      onLeave={onClose}
                      onRemoveSelf={post.user_id !== user?.id ? () => leaveTag(post) : undefined}
                    />
                    <PostMetadata post={post} onLeave={onClose} />
                  </View>
                ) : null}

                <PostResponses
                  postId={post.id}
                  ownerId={post.user_id}
                  onReveal={reveal}
                  onLeave={onClose}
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
      {safety.sheet}
      <OwnPlateSheet
        post={editing}
        onClose={() => setEditing(null)}
        onEdited={(id, patch) => {
          setPatches((current) => ({ ...current, [id]: { ...current[id], ...patch } }));
          onChanged?.();
        }}
        onDeleted={(id) => {
          const next = new Set(deleted).add(id);
          setDeleted(next);
          onChanged?.();
          // The list starts at the plate you opened, so deleting that one (or the last one) closes the viewer.
          if (id === startId || !posts.some((post) => !next.has(post.id))) onClose();
        }}
      />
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
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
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
