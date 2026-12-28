import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View, type HostInstance } from 'react-native';
import { Image } from 'expo-image';
import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';
import { PEEK_CLOSE_MS, ReactionPeek, type ReactionPeekData } from '@/components/ReactionPeek';
import { useSafetySheet } from '@/components/SafetySheet';
import { SelfieCam } from '@/components/SelfieCam';
import { errorText } from '@/lib/copy';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, imageFade, radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { timeAgo } from '@/lib/meals';
import { completeMention, mentionMatches, mentionParts, mentionQuery } from '@/lib/mentions';
import { signPaths } from '@/lib/photos';
import { plateGone } from '@/lib/posts';
import { myFoodies, type MiniProfile } from '@/lib/recs';
import { supabase } from '@/lib/supabase';
import type { PostComment, PostReaction, ResponseAction } from '@/lib/types';
import { uploadJpeg, type Shot } from '@/lib/upload';
import { signedSource } from '@/lib/imageSource';

const EMOJIS = ['\u{1F60D}', '\u{1F60B}', '\u{1F924}', '\u{1F525}', '\u{1F602}', '\u{1F44F}', '\u{1F44E}'];
const COMMENT_PAGE = 50;
const COMMENT_SELECT = '*, profiles:profiles!post_comments_user_id_fkey(username, display_name, avatar_url)';
const PENDING_PREFIX = 'pending-';

/** Why a comment or reaction was refused. A plate deleted while it was open is the usual reason, so check for that. */
async function refusedText(postId: string, err: unknown, fallback: string) {
  if (await plateGone(postId).catch(() => false)) return 'this plate isn’t here anymore.';
  return errorText(err, fallback);
}

function isPendingComment(comment: PostComment) {
  return comment.id.startsWith(PENDING_PREFIX);
}

async function removePhoto(path: string) {
  const { error } = await supabase.storage.from('post-reactions').remove([path]);
  if (error) console.warn('Could not remove reaction photo:', error.message);
}

export function PostResponses({
  postId,
  ownerId,
  onReveal,
  startAction,
  onLeave,
  onDraft,
}: {
  postId: string;
  /** Plate owners see everyone's reactions but can't react to their own plate. */
  ownerId: string;
  onReveal?: (target: HostInstance | null) => void;
  /** Once loaded, opens the selfie reaction camera or puts the cursor in the comment box. */
  startAction?: ResponseAction;
  /** Closes whatever modal this is shown in before opening someone's profile. */
  onLeave?: (then: () => void) => void;
  /** Whether something typed or snapped here is still unsent. Pass a stable function. */
  onDraft?: (postId: string, drafting: boolean) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user, profile } = useAuth();
  const [comments, setComments] = useState<PostComment[]>([]);
  const [reactions, setReactions] = useState<PostReaction[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [paging, setPaging] = useState(false);
  const [savingReaction, setSavingReaction] = useState(false);
  const [photoPending, setPhotoPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [commentFocused, setCommentFocused] = useState(false);
  const [editingReaction, setEditingReaction] = useState(false);
  const [emoji, setEmoji] = useState(EMOJIS[0]);
  const [shot, setShot] = useState<Shot | null>(null);
  const [selfieOpen, setSelfieOpen] = useState(false);
  const [peek, setPeek] = useState<ReactionPeekData | null>(null);
  const [circle, setCircle] = useState<MiniProfile[] | null>(null);
  const request = useRef(0);

  // Lets the viewer keep a stray swipe from throwing away a comment or reaction that isn't sent yet. One still on its
  // way counts, since a failure puts it back in the box. One-tap emojis don't: there's nothing to write again.
  const savedEmoji = reactions.find((reaction) => reaction.user_id === user?.id)?.emoji;
  const drafting =
    !!body.trim() ||
    !!shot ||
    photoPending ||
    comments.some(isPendingComment) ||
    (editingReaction && emoji !== (savedEmoji || EMOJIS[0]));
  useEffect(() => {
    if (!drafting || !onDraft) return;
    onDraft(postId, true);
    return () => onDraft(postId, false);
  }, [drafting, onDraft, postId]);
  const ringRefs = useRef(new Map<string, HostInstance>());
  const composerRef = useRef<HostInstance>(null);
  const commentBarRef = useRef<HostInstance>(null);
  const commentInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const started = useRef(false);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (leaveTimer.current) clearTimeout(leaveTimer.current);
    },
    []
  );

  /** Opens someone's profile. From the reaction peek, its circle shrinks away first so two modals don't close at once. */
  function openProfile(userId: string, fromPeek = false) {
    if (!userId || userId === user?.id) return;
    buzz.tick();
    const go = () => {
      const open = () => router.push({ pathname: '/foodie/[id]', params: { id: userId } });
      if (onLeave) onLeave(open);
      else open();
    };
    if (!fromPeek) {
      go();
      return;
    }
    setPeek(null);
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    leaveTimer.current = setTimeout(go, PEEK_CLOSE_MS);
  }

  /** Opens the profile behind an @handle in a comment. */
  async function openHandle(handle: string) {
    const known =
      circle?.find((person) => person.username.toLowerCase() === handle)?.id ??
      comments.find((comment) => comment.profiles?.username.toLowerCase() === handle)?.user_id;
    if (known) {
      openProfile(known);
      return;
    }
    const { data } = await supabase.from('profiles').select('id').eq('username', handle).maybeSingle();
    if (data?.id) openProfile(data.id);
  }

  // Suggestions while typing @: your foodies and anyone already in the thread.
  const typing = commentFocused ? mentionQuery(body) : null;
  const mentionPeople = [
    ...(circle ?? []),
    ...comments.flatMap((comment) => (comment.profiles && comment.user_id !== user?.id ? [comment.profiles] : [])),
  ];
  const suggestions = typing ? mentionMatches(mentionPeople, typing.query) : [];

  const wantsCircle = Boolean(typing) && !circle;
  const viewerId = user?.id;
  useEffect(() => {
    if (!wantsCircle || !viewerId) return;
    let alive = true;
    myFoodies(viewerId)
      .then((people) => alive && setCircle(people))
      .catch(() => alive && setCircle([]));
    return () => {
      alive = false;
    };
  }, [wantsCircle, viewerId]);

  function pickMention(username: string) {
    if (!typing) return;
    buzz.tick();
    setBody((current) => completeMention(current, typing.start, username));
  }

  const isOwner = Boolean(user) && user?.id === ownerId;
  const visibleReactions = reactions.filter((reaction) => reaction.user_id !== ownerId);
  const ownReaction = isOwner ? undefined : visibleReactions.find((reaction) => reaction.user_id === user?.id);
  const orderedReactions = [
    ...(ownReaction ? [ownReaction] : []),
    ...visibleReactions.filter((reaction) => reaction.user_id !== user?.id),
  ];
  const orderedComments = [...comments].reverse();
  const draftPhoto = shot?.uri ?? ownReaction?.photoUrl ?? null;
  const reactionUnchanged = Boolean(ownReaction) && !shot && emoji === ownReaction?.emoji;
  const myName = profile?.display_name || profile?.username || 'you';
  const me = profile
    ? { username: profile.username, display_name: profile.display_name, avatar_url: profile.avatar_url }
    : null;
  const canSendComment = Boolean(body.trim()) && !loading;
  const showReactions = orderedReactions.length > 0 || (!isOwner && !loading);

  const load = useCallback(async () => {
    const version = ++request.current;
    setLoading(true);
    setError(null);
    try {
      const { data: rows, error: commentError } = await supabase
        .from('post_comments')
        .select(COMMENT_SELECT)
        .eq('post_id', postId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(0, COMMENT_PAGE - 1)
        .returns<PostComment[]>();
      if (commentError) throw commentError;

      const allReactions: PostReaction[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error: reactionError } = await supabase
          .from('post_reactions')
          .select('*, profiles:profiles!post_reactions_user_id_fkey(username, display_name, avatar_url)')
          .eq('post_id', postId)
          .order('user_id')
          .range(offset, offset + 499)
          .returns<PostReaction[]>();
        if (reactionError) throw reactionError;
        allReactions.push(...data);
        if (data.length < 500) break;
      }

      const urls = await signPaths(
        allReactions.map((reaction) => reaction.photo_path),
        'post-reactions'
      );
      if (version !== request.current) return;

      setComments(rows);
      setHasMore(rows.length === COMMENT_PAGE);
      setReactions(
        allReactions.map((reaction) => ({
          ...reaction,
          photoUrl: reaction.photo_path ? (urls.get(reaction.photo_path) ?? null) : null,
        }))
      );
    } catch (err) {
      if (version === request.current) {
        setError(errorText(err, 'could not load comments and reactions. please retry.'));
      }
    } finally {
      if (version === request.current) setLoading(false);
    }
  }, [postId]);

  const safety = useSafetySheet(() => load());

  useEffect(() => {
    load();
    return () => {
      request.current += 1;
    };
  }, [load]);

  useEffect(() => {
    if (!editingReaction) return;
    const frame = requestAnimationFrame(() => onReveal?.(composerRef.current));
    return () => cancelAnimationFrame(frame);
  }, [editingReaction, selfieOpen, onReveal]);

  useEffect(() => {
    if (!startAction || loading || started.current) return;
    if (startAction === 'react') {
      started.current = true;
      if (!isOwner) openReactionComposer(true);
      return;
    }
    // Let the viewer finish sliding in, so the keyboard rises under a comment box that's already in place.
    const timer = setTimeout(() => {
      started.current = true;
      commentInputRef.current?.focus();
    }, 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, as soon as the responses have loaded
  }, [startAction, loading, isOwner]);

  function putOwnReaction(next: PostReaction | null) {
    if (!user) return;
    setReactions((current) => {
      const others = current.filter((reaction) => reaction.user_id !== user.id);
      return next ? [next, ...others] : others;
    });
  }

  function openReactionComposer(withSelfie = false) {
    if (isOwner || savingReaction) return;
    buzz.tick();
    setShot(null);
    setEmoji(ownReaction?.emoji || EMOJIS[0]);
    setSelfieOpen(withSelfie);
    setEditingReaction(true);
  }

  function peekReaction(reaction: PostReaction, name: string, own: boolean) {
    const photoUrl = reaction.photoUrl;
    if (!photoUrl) return;
    buzz.tick();
    const base = { photoUrl, emoji: reaction.emoji, name, createdAt: reaction.created_at, own, userId: reaction.user_id };
    const ring = ringRefs.current.get(reaction.user_id);
    if (!ring) {
      setPeek({ ...base, origin: null });
      return;
    }
    ring.measureInWindow((x, y, width) => setPeek({ ...base, origin: width > 0 ? { x, y, size: width } : null }));
  }

  function closeReactionComposer() {
    buzz.tick();
    setShot(null);
    setSelfieOpen(false);
    setEditingReaction(false);
  }

  async function quickReact(nextEmoji: string) {
    if (!user || isOwner || savingReaction || loading) return;
    const previous = ownReaction ?? null;
    buzz.pop();
    setError(null);
    setSavingReaction(true);
    putOwnReaction({
      post_id: postId,
      user_id: user.id,
      emoji: nextEmoji,
      photo_path: previous?.photo_path ?? null,
      photoUrl: previous?.photoUrl ?? null,
      created_at: previous?.created_at ?? new Date().toISOString(),
      profiles: me,
    });
    try {
      const { error: saveError } = await supabase.from('post_reactions').upsert(
        {
          post_id: postId,
          user_id: user.id,
          emoji: nextEmoji,
          photo_path: previous?.photo_path ?? null,
        },
        { onConflict: 'post_id,user_id' }
      );
      if (saveError) throw saveError;
    } catch (err) {
      putOwnReaction(previous);
      buzz.error();
      setError(await refusedText(postId, err, 'could not save your reaction.'));
    } finally {
      setSavingReaction(false);
    }
  }

  async function moreComments() {
    setPaging(true);
    setError(null);
    try {
      const saved = comments.filter((comment) => !isPendingComment(comment)).length;
      const { data, error: queryError } = await supabase
        .from('post_comments')
        .select(COMMENT_SELECT)
        .eq('post_id', postId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(saved, saved + COMMENT_PAGE - 1)
        .returns<PostComment[]>();
      if (queryError) throw queryError;
      setComments((current) => [...current, ...data.filter((row) => !current.some((item) => item.id === row.id))]);
      setHasMore(data.length === COMMENT_PAGE);
    } catch (err) {
      setError(errorText(err, 'could not load earlier comments.'));
    } finally {
      setPaging(false);
    }
  }

  async function sendComment() {
    const text = body.trim();
    if (!user || !text || loading) return;
    const tempId = `${PENDING_PREFIX}${Crypto.randomUUID()}`;
    setComments((current) => [
      {
        id: tempId,
        post_id: postId,
        user_id: user.id,
        body: text,
        created_at: new Date().toISOString(),
        profiles: me,
      },
      ...current,
    ]);
    setBody('');
    setError(null);
    buzz.success();
    requestAnimationFrame(() => onReveal?.(commentBarRef.current));
    try {
      const { data, error: insertError } = await supabase
        .from('post_comments')
        .insert({ post_id: postId, user_id: user.id, body: text })
        .select(COMMENT_SELECT)
        .single<PostComment>();
      if (insertError) throw insertError;
      setComments((current) => current.map((comment) => (comment.id === tempId ? data : comment)));
    } catch (err) {
      setComments((current) => current.filter((comment) => comment.id !== tempId));
      setBody((draft) => draft || text);
      buzz.error();
      setError(await refusedText(postId, err, 'could not send your comment.'));
    }
  }

  async function deleteComment(id: string) {
    const index = comments.findIndex((comment) => comment.id === id);
    const removed = comments[index];
    if (!removed) return;
    buzz.tick();
    setError(null);
    setComments((current) => current.filter((comment) => comment.id !== id));
    const { error: deleteError } = await supabase.from('post_comments').delete().eq('id', id);
    if (!deleteError) return;
    setComments((current) => {
      if (current.some((comment) => comment.id === id)) return current;
      const next = [...current];
      next.splice(Math.min(index, next.length), 0, removed);
      return next;
    });
    buzz.error();
    setError(errorText(deleteError, 'could not remove your comment.'));
  }

  async function saveReaction() {
    if (!user || isOwner || savingReaction) return;
    const previous = ownReaction ?? null;
    const draftShot = shot;
    const draftEmoji = emoji;
    setError(null);
    setSavingReaction(true);
    setPhotoPending(Boolean(draftShot));
    putOwnReaction({
      post_id: postId,
      user_id: user.id,
      emoji: draftEmoji,
      photo_path: previous?.photo_path ?? null,
      photoUrl: draftShot?.uri ?? previous?.photoUrl ?? null,
      created_at: previous?.created_at ?? new Date().toISOString(),
      profiles: me,
    });
    setShot(null);
    setSelfieOpen(false);
    setEditingReaction(false);
    buzz.success();

    let uploaded: string | null = null;
    try {
      if (draftShot) {
        uploaded = await uploadJpeg(`${user.id}/${postId}/${Crypto.randomUUID()}.jpg`, draftShot, 'post-reactions');
      }
      const photoPath = uploaded ?? previous?.photo_path ?? null;
      const { error: saveError } = await supabase.from('post_reactions').upsert(
        {
          post_id: postId,
          user_id: user.id,
          emoji: draftEmoji,
          photo_path: photoPath,
        },
        { onConflict: 'post_id,user_id' }
      );
      if (saveError) throw saveError;
      uploaded = null;
      setReactions((current) =>
        current.map((reaction) => (reaction.user_id === user.id ? { ...reaction, photo_path: photoPath } : reaction))
      );
      if (previous?.photo_path && previous.photo_path !== photoPath) await removePhoto(previous.photo_path);
    } catch (err) {
      if (uploaded) await removePhoto(uploaded);
      putOwnReaction(previous);
      setShot(draftShot);
      setEmoji(draftEmoji);
      setEditingReaction(true);
      buzz.error();
      setError(await refusedText(postId, err, 'could not save your reaction.'));
    } finally {
      setSavingReaction(false);
      setPhotoPending(false);
    }
  }

  async function removeReaction() {
    const previous = ownReaction;
    if (!user || isOwner || savingReaction || !previous) return;
    setError(null);
    setSavingReaction(true);
    putOwnReaction(null);
    setShot(null);
    setSelfieOpen(false);
    setEditingReaction(false);
    buzz.tick();
    try {
      const { error: deleteError } = await supabase
        .from('post_reactions')
        .delete()
        .eq('post_id', postId)
        .eq('user_id', user.id);
      if (deleteError) throw deleteError;
      if (previous.photo_path) await removePhoto(previous.photo_path);
    } catch (err) {
      putOwnReaction(previous);
      buzz.error();
      setError(errorText(err, 'could not remove your reaction.'));
    } finally {
      setSavingReaction(false);
    }
  }

  return (
    <View style={styles.wrap}>
      {loading ? (
        <Skeleton style={styles.skeletonRow}>
          {[34, 26, 30, 24].map((label, index) => (
            <View key={index} style={styles.reactionItem}>
              <Bone w={50} h={50} r={25} />
              <Bone w={label} h={7} r={4} />
            </View>
          ))}
        </Skeleton>
      ) : showReactions ? (
        <View style={styles.reactionsSection}>
          {orderedReactions.length === 0 && !editingReaction ? (
            <View style={styles.quickBar}>
              <View style={styles.quickEmojiRow}>
                {EMOJIS.map((item) => (
                  <PressableScale
                    key={item}
                    accessibilityRole="button"
                    accessibilityLabel={`quick react ${item}`}
                    disabled={savingReaction}
                    pressedScale={0.86}
                    onPress={() => quickReact(item)}
                    style={styles.quickEmojiBtn}
                  >
                    <Text style={styles.quickEmoji}>{item}</Text>
                  </PressableScale>
                ))}
              </View>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel="react with a selfie"
                disabled={savingReaction}
                pressedScale={0.92}
                onPress={() => openReactionComposer(true)}
                style={styles.cameraCircleBtn}
              >
                <Icon ios="camera.fill" md="photo_camera" size={14} color={colors.textMuted} />
              </PressableScale>
            </View>
          ) : orderedReactions.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.reactionsStrip}>
              {!isOwner && !ownReaction && !editingReaction ? (
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel="react"
                  disabled={savingReaction}
                  pressedScale={0.94}
                  onPress={() => openReactionComposer()}
                  style={styles.reactionItem}
                >
                  <View style={styles.addReactionCircle}>
                    <Icon ios="plus" md="add" size={18} color={colors.textMuted} />
                  </View>
                  <Text style={styles.reactionLabel} numberOfLines={1}>
                    react
                  </Text>
                </PressableScale>
              ) : null}

              {orderedReactions.map((reaction) => {
                const isOwn = reaction.user_id === user?.id;
                const name = reaction.profiles?.display_name || reaction.profiles?.username || 'foodie';
                const bubble = (
                  <>
                    <View
                      ref={(node) => {
                        if (node) ringRefs.current.set(reaction.user_id, node);
                        else ringRefs.current.delete(reaction.user_id);
                      }}
                      collapsable={false}
                      style={[
                        styles.reactionRing,
                        isOwn && styles.reactionRingOwn,
                        isOwn && photoPending && styles.pending,
                      ]}
                    >
                      {reaction.photoUrl ? (
                        <Image
                          source={signedSource(reaction.photoUrl)}
                          style={styles.reactionPhoto}
                          contentFit="cover"
                          transition={imageFade(140)}
                          accessibilityLabel={`${name.toLowerCase()}'s reaction photo`}
                        />
                      ) : (
                        <Avatar name={name} path={reaction.profiles?.avatar_url} size={44} />
                      )}
                      <View style={styles.emojiBadge}>
                        <Text style={styles.emojiBadgeText}>{reaction.emoji}</Text>
                      </View>
                    </View>
                    <Text style={[styles.reactionLabel, isOwn && styles.reactionLabelOwn]} numberOfLines={1}>
                      {isOwn ? 'you' : name.toLowerCase()}
                    </Text>
                  </>
                );

                const hasPhoto = Boolean(reaction.photoUrl);
                if (isOwn || hasPhoto) {
                  return (
                    <PressableScale
                      key={reaction.user_id}
                      accessibilityRole="button"
                      accessibilityLabel={
                        isOwn && editingReaction
                          ? 'cancel'
                          : hasPhoto
                            ? `view ${isOwn ? 'your' : `${name.toLowerCase()}'s`} reaction`
                            : 'edit reaction'
                      }
                      disabled={isOwn && savingReaction}
                      pressedScale={0.95}
                      onPress={() => {
                        if (isOwn && editingReaction) closeReactionComposer();
                        else if (hasPhoto) peekReaction(reaction, isOwn ? 'you' : name.toLowerCase(), isOwn);
                        else openReactionComposer();
                      }}
                      style={styles.reactionItem}
                    >
                      {bubble}
                    </PressableScale>
                  );
                }

                return (
                  <PressableScale
                    key={reaction.user_id}
                    accessibilityRole="link"
                    accessibilityLabel={`open ${name.toLowerCase()}'s profile`}
                    pressedScale={0.95}
                    onPress={() => openProfile(reaction.user_id)}
                    style={styles.reactionItem}
                  >
                    {bubble}
                  </PressableScale>
                );
              })}
            </ScrollView>
          ) : null}

          {editingReaction && !isOwner ? (
            <View ref={composerRef} collapsable={false} style={styles.composerCard}>
              {selfieOpen ? (
                <SelfieCam
                  maskColor={colors.card}
                  onShot={(next) => {
                    buzz.tick();
                    setShot(next);
                    setSelfieOpen(false);
                  }}
                  onCancel={() => setSelfieOpen(false)}
                />
              ) : (
                <View style={styles.composerTop}>
                  <View style={[styles.reactionRing, styles.reactionRingOwn]}>
                    {draftPhoto ? (
                      <Image source={{ uri: draftPhoto }} style={styles.reactionPhoto} contentFit="cover" />
                    ) : (
                      <Avatar name={myName} path={profile?.avatar_url} size={44} />
                    )}
                    <View style={styles.emojiBadge}>
                      <Text style={styles.emojiBadgeText}>{emoji}</Text>
                    </View>
                  </View>

                  <View style={styles.photoChips}>
                    <PressableScale
                      accessibilityRole="button"
                      accessibilityLabel={draftPhoto ? 'retake selfie' : 'add a selfie'}
                      pressedScale={0.95}
                      onPress={() => {
                        buzz.tick();
                        setSelfieOpen(true);
                      }}
                      style={styles.photoChip}
                    >
                      <Icon ios="camera.fill" md="photo_camera" size={12} color={colors.text} />
                      <Text style={styles.photoChipText}>{draftPhoto ? 'retake' : 'selfie'}</Text>
                    </PressableScale>
                  </View>

                  <PressableScale
                    accessibilityRole="button"
                    accessibilityLabel="cancel"
                    hitSlop={10}
                    pressedScale={0.9}
                    onPress={closeReactionComposer}
                    style={styles.closeComposerBtn}
                  >
                    <Icon ios="xmark" md="close" size={14} color={colors.textMuted} />
                  </PressableScale>
                </View>
              )}

              <View style={styles.emojiPickerRow}>
                {EMOJIS.map((item) => {
                  const active = emoji === item;
                  return (
                    <PressableScale
                      key={item}
                      accessibilityRole="button"
                      accessibilityLabel={`react ${item}`}
                      accessibilityState={{ selected: active }}
                      pressedScale={0.9}
                      onPress={() => {
                        buzz.tick();
                        setEmoji(item);
                      }}
                      style={[styles.emojiOption, active && styles.emojiOptionSelected]}
                    >
                      <Text style={styles.emojiOptionText}>{item}</Text>
                    </PressableScale>
                  );
                })}
              </View>

              {selfieOpen ? null : (
                <View style={[styles.composerFooter, ownReaction && styles.composerFooterSplit]}>
                  {ownReaction ? (
                    <Button
                      label="remove"
                      variant="danger"
                      size="sm"
                      disabled={savingReaction}
                      accessibilityLabel="remove your reaction"
                      onPress={removeReaction}
                    />
                  ) : null}
                  <Button
                    label={ownReaction ? 'update reaction' : 'send reaction'}
                    size="sm"
                    disabled={reactionUnchanged || savingReaction}
                    onPress={saveReaction}
                  />
                </View>
              )}
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.commentsSection}>
        {hasMore ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="earlier comments"
            disabled={paging}
            pressedScale={0.96}
            onPress={moreComments}
          >
            <Text style={styles.earlierLink}>view earlier comments</Text>
          </PressableScale>
        ) : null}

        {orderedComments.length > 0 ? (
          <View style={styles.commentList}>
            {orderedComments.map((comment) => {
              const author = comment.profiles?.display_name || comment.profiles?.username || 'foodie';
              const isOwn = comment.user_id === user?.id;
              const pending = isPendingComment(comment);
              return (
                <View key={comment.id} style={[styles.commentRow, pending && styles.pending]}>
                  <PressableScale
                    accessibilityRole={isOwn ? undefined : 'link'}
                    accessibilityLabel={isOwn ? undefined : `open ${author.toLowerCase()}'s profile`}
                    disabled={isOwn || pending}
                    pressedScale={0.92}
                    hitSlop={4}
                    onPress={() => openProfile(comment.user_id)}
                  >
                    <Avatar name={author} path={comment.profiles?.avatar_url} size={28} />
                  </PressableScale>
                  <View style={styles.commentContent}>
                    <View style={styles.commentMetaRow}>
                      <Text
                        style={styles.commentAuthor}
                        numberOfLines={1}
                        suppressHighlighting
                        accessibilityRole={isOwn ? undefined : 'link'}
                        onPress={isOwn || pending ? undefined : () => openProfile(comment.user_id)}
                      >
                        {author.toLowerCase()}
                      </Text>
                      <Text style={styles.commentTime}>{timeAgo(comment.created_at)}</Text>
                    </View>
                    <Text style={styles.commentBody}>
                      {mentionParts(comment.body).map((part, index) =>
                        part.handle ? (
                          <Text
                            key={index}
                            style={styles.mention}
                            accessibilityRole="link"
                            onPress={() => openHandle(part.handle!)}
                          >
                            {part.text}
                          </Text>
                        ) : (
                          part.text
                        )
                      )}
                    </Text>
                  </View>
                  {!isOwn && !pending && user ? (
                    <PressableScale
                      accessibilityRole="button"
                      accessibilityLabel={`report or block ${author.toLowerCase()}`}
                      hitSlop={10}
                      pressedScale={0.9}
                      onPress={() =>
                        safety.open({ type: 'comment', id: comment.id, userId: comment.user_id, name: author })
                      }
                      style={styles.deleteCommentBtn}
                    >
                      <Icon ios="ellipsis" md="more_horiz" size={13} color={colors.textFaint} />
                    </PressableScale>
                  ) : null}
                  {isOwn && !pending ? (
                    <PressableScale
                      accessibilityRole="button"
                      accessibilityLabel="delete your comment"
                      hitSlop={10}
                      pressedScale={0.9}
                      onPress={() => deleteComment(comment.id)}
                      style={styles.deleteCommentBtn}
                    >
                      <Icon ios="xmark" md="close" size={12} color={colors.textFaint} />
                    </PressableScale>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : null}

        {suggestions.length ? (
          <ScrollView
            horizontal
            keyboardShouldPersistTaps="always"
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.mentionRow}
          >
            {suggestions.map((person) => (
              <PressableScale
                key={person.username}
                accessibilityRole="button"
                accessibilityLabel={`mention ${person.display_name || person.username}`}
                pressedScale={0.95}
                onPress={() => pickMention(person.username)}
                style={styles.mentionChip}
              >
                <Avatar name={person.display_name || person.username} path={person.avatar_url} size={20} />
                <Text style={styles.mentionChipText} numberOfLines={1}>
                  @{person.username}
                </Text>
              </PressableScale>
            ))}
          </ScrollView>
        ) : null}

        <View
          ref={commentBarRef}
          collapsable={false}
          style={[styles.commentInputBar, commentFocused && styles.commentInputFocused]}
        >
          <TextInput
            ref={commentInputRef}
            value={body}
            onChangeText={setBody}
            maxLength={500}
            placeholder="add a comment..."
            placeholderTextColor={colors.textFaint}
            selectionColor={colors.accent}
            accessibilityLabel="add a comment"
            autoCapitalize="none"
            returnKeyType="send"
            onSubmitEditing={sendComment}
            onFocus={() => {
              setCommentFocused(true);
              onReveal?.(commentBarRef.current);
            }}
            onBlur={() => setCommentFocused(false)}
            style={styles.commentInput}
          />
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="send comment"
            disabled={!canSendComment}
            pressedScale={0.9}
            onPress={sendComment}
            style={[styles.sendBtn, canSendComment && styles.sendBtnActive]}
          >
            <Icon
              ios="arrow.up"
              md="arrow_upward"
              size={15}
              color={canSendComment ? colors.onAccent : colors.textFaint}
            />
          </PressableScale>
        </View>
      </View>

      {error ? (
        <View style={styles.errorBox}>
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="retry responses"
            disabled={loading || paging || savingReaction}
            pressedScale={0.95}
            onPress={load}
          >
            <Text style={styles.earlierLink}>retry</Text>
          </PressableScale>
        </View>
      ) : null}

      <ReactionPeek
        peek={peek}
        onClose={() => setPeek(null)}
        onEdit={() => {
          setPeek(null);
          openReactionComposer();
        }}
        onReport={(shown) => {
          setPeek(null);
          // Wait for the lightbox to zoom away; iOS can't present the sheet while it's dismissing.
          setTimeout(
            () => safety.open({ type: 'reaction', id: postId, userId: shown.userId, name: shown.name }),
            PEEK_CLOSE_MS
          );
        }}
        onProfile={(shown) => openProfile(shown.userId, true)}
      />
      {safety.sheet}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: {
    gap: space.md + 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
    paddingTop: space.md,
  },
  reactionsSection: {
    gap: space.md,
  },
  commentsSection: {
    gap: space.md,
  },
  skeletonRow: {
    flexDirection: 'row',
    gap: 14,
    paddingVertical: 2,
  },
  pending: {
    opacity: 0.5,
  },
  quickBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  quickEmojiRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: space.xs,
  },
  quickEmojiBtn: {
    flex: 1,
    maxWidth: 40,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickEmoji: {
    fontSize: 20,
  },
  cameraCircleBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: c.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reactionsStrip: {
    gap: 14,
    paddingVertical: 2,
    paddingRight: 4,
  },
  reactionItem: {
    width: 56,
    alignItems: 'center',
    gap: 5,
  },
  addReactionCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: c.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reactionRing: {
    width: 50,
    height: 50,
    borderRadius: 25,
    padding: 2,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reactionRingOwn: {
    borderWidth: 1.5,
    borderColor: c.accent,
  },
  reactionPhoto: {
    width: '100%',
    height: '100%',
    borderRadius: 23,
  },
  emojiBadge: {
    position: 'absolute',
    bottom: -2,
    right: -4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: c.surface,
    borderWidth: 1.5,
    borderColor: c.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiBadgeText: {
    fontSize: 12.5,
  },
  reactionLabel: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    color: c.textMuted,
    maxWidth: 56,
  },
  reactionLabelOwn: {
    fontFamily: fonts.semibold,
    color: c.text,
  },
  composerCard: {
    padding: space.md,
    borderRadius: radii.lg,
    backgroundColor: c.card,
    gap: space.md,
  },
  composerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  photoChips: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  photoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: radii.pill,
    backgroundColor: c.fill,
  },
  photoChipText: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: c.text,
  },
  closeComposerBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiPickerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 4,
  },
  emojiOption: {
    flex: 1,
    height: 40,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiOptionSelected: {
    backgroundColor: c.fill,
  },
  emojiOptionText: {
    fontSize: 21,
  },
  composerFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: space.sm,
  },
  composerFooterSplit: {
    justifyContent: 'space-between',
  },
  earlierLink: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: c.textMuted,
  },
  commentList: {
    gap: space.sm + 4,
  },
  commentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  commentContent: {
    flex: 1,
    gap: 1,
  },
  commentMetaRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  commentAuthor: {
    fontFamily: fonts.semibold,
    fontSize: 13.5,
    color: c.text,
    flexShrink: 1,
  },
  commentTime: {
    fontFamily: fonts.regular,
    fontSize: 11.5,
    color: c.textFaint,
  },
  commentBody: {
    fontFamily: fonts.regular,
    fontSize: 14.5,
    lineHeight: 20,
    color: c.text,
  },
  mention: {
    fontFamily: fonts.semibold,
    color: c.accent,
  },
  mentionRow: {
    gap: space.xs,
    paddingVertical: 2,
  },
  mentionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 4,
    paddingRight: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: c.fill,
    maxWidth: 180,
  },
  mentionChipText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: c.text,
    flexShrink: 1,
  },
  deleteCommentBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  commentInputBar: {
    minHeight: 42,
    paddingLeft: 15,
    paddingRight: 6,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: c.card,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  commentInputFocused: {
    backgroundColor: c.fill,
  },
  commentInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 5,
    fontFamily: fonts.regular,
    fontSize: 14.5,
    color: c.text,
  },
  sendBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnActive: {
    backgroundColor: c.accent,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  error: {
    ...type.meta,
    color: c.danger,
    flex: 1,
  },
}));
