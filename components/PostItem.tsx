import { memo } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { MealPhoto } from '@/components/MealPhoto';
import { PostMetadata } from '@/components/PostMetadata';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, gutter, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { plateMeal, timeAgo } from '@/lib/meals';
import { reactionSummary } from '@/lib/responses';
import { POST_TAGS, type PostWithPhotos, type ResponseAction, type ResponsePreview } from '@/lib/types';
import { AteWith } from '@/components/AteWith';

export type FeedPost = PostWithPhotos & ResponsePreview;

export const FEED_COMMENT_PREVIEW = 2;
/** Embeds a `ResponsePreview` in a posts query; order and limit `latest_comments` alongside it. */
export const FEED_RESPONSES =
  `${POST_TAGS}, ` +
  'comment_count:post_comments(count), ' +
  'latest_comments:post_comments(id, post_id, user_id, body, created_at, ' +
  'profiles:profiles!post_comments_user_id_fkey(username, display_name, avatar_url)), ' +
  'reactions:post_reactions(emoji, user_id)';

/** Memoized: the feed re-renders as you scroll (to pick the song that plays), and plates don't need to. */
export const PostItem = memo(function PostItem({
  post,
  onOpen,
  onMore,
}: {
  post: FeedPost;
  onOpen?: (post: FeedPost, action?: ResponseAction) => void;
  /** The "…" menu: report or block on someone else's plate, edit or delete on yours. */
  onMore?: (post: FeedPost) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const name = post.profiles?.display_name || post.profiles?.username || 'foodie';
  const hasNoteOrMeta = !!(post.caption || post.dish || post.location_name || post.apple_music_url);
  const canReact = Boolean(user) && user?.id !== post.user_id;
  const reacted = reactionSummary(post.reactions ?? [], post.user_id);
  const latest = [...(post.latest_comments ?? [])].reverse();
  const commentCount = Math.max(post.comment_count?.[0]?.count ?? 0, latest.length);
  const openFoodie = (id: string) => {
    if (!user || id === user.id) return;
    buzz.tick();
    router.push({ pathname: '/foodie/[id]', params: { id } });
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <PressableScale
          accessibilityRole={canReact ? 'link' : undefined}
          accessibilityLabel={canReact ? `open ${name.toLowerCase()}'s profile` : undefined}
          disabled={!canReact}
          pressedScale={0.98}
          onPress={() => openFoodie(post.user_id)}
          style={styles.who}
        >
          <Avatar name={name} path={post.profiles?.avatar_url} size={34} />
          <Text style={styles.name} numberOfLines={1}>
            {name.toLowerCase()}
          </Text>
        </PressableScale>
        <Text style={styles.meta}>
          {plateMeal(post)} · {post.backdated ? 'added late' : timeAgo(post.created_at)}
        </Text>
        {onMore && user ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={canReact ? `report or block ${name.toLowerCase()}` : 'edit or delete your plate'}
            hitSlop={10}
            pressedScale={0.9}
            onPress={() => onMore(post)}
          >
            <Icon ios="ellipsis" md="more_horiz" size={18} color={colors.textMuted} />
          </PressableScale>
        ) : null}
      </View>

      <MealPhoto
        food={post.foodUrl}
        selfie={post.selfieUrl}
        onPress={post.foodUrl && onOpen ? () => onOpen(post) : undefined}
      />

      {hasNoteOrMeta || post.tags?.length ? (
        <View style={styles.details}>
          {post.caption ? <Text style={styles.caption}>{post.caption}</Text> : null}
          <AteWith tags={post.tags} />
          <PostMetadata post={post} />
        </View>
      ) : null}

      {onOpen ? (
        <View style={styles.actionsRow}>
          {canReact ? (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={`react to ${name.toLowerCase()}'s plate`}
              pressedScale={0.96}
              hitSlop={8}
              onPress={() => onOpen(post, 'react')}
              style={styles.actionBtn}
            >
              <Icon ios="face.smiling" md="sentiment_satisfied" size={16} color={colors.textMuted} />
              <Text style={styles.actionText}>react</Text>
            </PressableScale>
          ) : null}
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={`comment on ${name.toLowerCase()}'s plate`}
            pressedScale={0.96}
            hitSlop={8}
            onPress={() => onOpen(post, 'comment')}
            style={styles.actionBtn}
          >
            <Icon ios="bubble.left" md="chat_bubble" size={15} color={colors.textMuted} />
            <Text style={styles.actionText}>comment</Text>
          </PressableScale>
        </View>
      ) : null}

      {onOpen && (reacted.count > 0 || latest.length > 0) ? (
        <View style={styles.responses}>
          {reacted.count > 0 ? (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={`${reacted.count} ${reacted.count === 1 ? 'reaction' : 'reactions'}, see them`}
              pressedScale={0.98}
              onPress={() => onOpen(post)}
              style={styles.reactionSummary}
            >
              <Text style={styles.reactionEmojis}>{reacted.emojis.join('')}</Text>
              <Text style={styles.responseMeta}>
                {reacted.count} {reacted.count === 1 ? 'reaction' : 'reactions'}
              </Text>
            </PressableScale>
          ) : null}
          {latest.length > 0 ? (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={commentCount === 1 ? 'see the comment' : `see all ${commentCount} comments`}
              pressedScale={0.99}
              onPress={() => onOpen(post)}
              style={styles.comments}
            >
              {commentCount > latest.length ? (
                <Text style={styles.responseMeta}>view all {commentCount} comments</Text>
              ) : null}
              {latest.map((comment) => {
                const author = comment.profiles?.display_name || comment.profiles?.username || 'foodie';
                const theirs = !!user && comment.user_id !== user.id;
                return (
                  <Text key={comment.id} style={styles.comment} numberOfLines={2}>
                    <Text
                      style={styles.commentAuthor}
                      suppressHighlighting
                      accessibilityRole={theirs ? 'link' : undefined}
                      onPress={theirs ? () => openFoodie(comment.user_id) : undefined}
                    >
                      {author.toLowerCase()}{' '}
                    </Text>
                    {comment.body}
                  </Text>
                );
              })}
            </PressableScale>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

const useStyles = makeStyles((c) => ({
  wrap: {
    paddingHorizontal: gutter,
    gap: space.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
  },
  who: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    flexShrink: 1,
  },
  name: {
    ...type.name,
    color: c.text,
    flexShrink: 1,
  },
  meta: {
    ...type.meta,
    color: c.textMuted,
    marginLeft: 'auto',
  },
  details: {
    gap: 6,
    paddingHorizontal: 2,
  },
  caption: {
    ...type.body,
    color: c.text,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    paddingHorizontal: 2,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 2,
  },
  actionText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: c.textMuted,
  },
  responses: {
    gap: space.sm,
    paddingHorizontal: 2,
  },
  reactionSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
  },
  reactionEmojis: {
    fontSize: 14,
    letterSpacing: 1,
  },
  responseMeta: {
    ...type.meta,
    color: c.textMuted,
  },
  comments: {
    gap: 4,
  },
  comment: {
    ...type.body,
    fontSize: 14,
    lineHeight: 20,
    color: c.text,
  },
  commentAuthor: {
    fontFamily: fonts.semibold,
  },
}));
