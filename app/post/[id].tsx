import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { PostViewer } from '@/components/PostViewer';
import { EmptyNote, StackHeader } from '@/components/recs/kit';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { gutter, radii, space, type } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import { dayLabel, localDate } from '@/lib/meals';
import { photosForPosts } from '@/lib/posts';
import { UUID } from '@/lib/scores';
import { supabase } from '@/lib/supabase';
import { POST_TAGS, type Post, type PostWithPhotos } from '@/lib/types';

/** Whose plate it is and which day it's for, when it stays hidden until you post for that day. */
type LockedPlate = {
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  eaten_on: string;
};

type State =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'error'; message: string }
  | { status: 'locked'; plate: LockedPlate }
  | { status: 'ready'; post: PostWithPhotos };

function leave() {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)');
}

/** One plate, opened from a plate, comment or reaction notification. */
export default function PostScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const postId = typeof id === 'string' && UUID.test(id) ? id.toLowerCase() : null;
  const [state, setState] = useState<State>({ status: postId ? 'loading' : 'missing' });
  const [attempt, setAttempt] = useState(0);
  const status = useRef(state.status);
  status.current = state.status;

  // Checked again on every visit, so coming back from posting opens the plate that was locked.
  useFocusEffect(
    useCallback(() => {
      if (!postId) {
        setState({ status: 'missing' });
        return;
      }
      if (status.current === 'ready') return;
      let alive = true;
      if (status.current !== 'locked') setState({ status: 'loading' });
      (async () => {
        try {
          const { data, error } = await supabase
            .from('posts')
            .select(`*, profiles:profiles!posts_user_id_fkey(*), ${POST_TAGS}`)
            .eq('id', postId)
            .maybeSingle();
          if (error) throw error;
          const row = data as Post | null;
          if (!row) {
            const plate = await lockedPlate(postId);
            if (alive) setState(plate ? { status: 'locked', plate } : { status: 'missing' });
            return;
          }
          const [post] = await photosForPosts([row]);
          if (alive) setState({ status: 'ready', post });
        } catch (err) {
          if (alive) setState({ status: 'error', message: errorText(err, 'could not open this plate.') });
        }
      })();
      return () => {
        alive = false;
      };
    }, [postId, attempt])
  );

  if (state.status === 'ready') {
    return (
      <View style={styles.fill}>
        <PostViewer posts={[state.post]} startId={state.post.id} onClose={leave} onHidden={leave} />
      </View>
    );
  }

  return (
    <Screen>
      <StackHeader onBack={leave} />
      {state.status === 'loading' ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.textMuted} />
        </View>
      ) : state.status === 'locked' && postId ? (
        <Locked plate={state.plate} postId={postId} />
      ) : state.status === 'error' ? (
        <EmptyNote
          ios="exclamationmark.triangle.fill"
          md="warning"
          title={state.message}
          action="try again"
          onAction={() => setAttempt((n) => n + 1)}
        />
      ) : (
        <EmptyNote
          ios="fork.knife"
          md="restaurant"
          title="this plate isn't here anymore"
          body="it may have been deleted, or you can't see it."
        />
      )}
    </Screen>
  );
}

/** A foodie's plate you can't see yet: say whose it is and get you posting, then back here to see it. */
function Locked({ plate, postId }: { plate: LockedPlate; postId: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const name = (plate.display_name || plate.username || 'your foodie').toLowerCase();
  const today = localDate();
  const past = plate.eaten_on < today;

  function openCamera() {
    buzz.tick();
    router.push({ pathname: '/capture', params: { then: postId, ...(past ? { date: plate.eaten_on } : {}) } });
  }

  return (
    <View style={styles.lockedWrap}>
      <View style={styles.locked}>
        <View>
          <Avatar name={name} path={plate.avatar_url} size={72} />
          <View style={styles.lockBadge}>
            <Icon ios="lock.fill" md="lock" color={colors.accent} size={13} />
          </View>
        </View>
        <Text style={styles.lockedTitle}>post to see {name}'s plate</Text>
        <Text style={styles.lockedMeta}>
          {past
            ? `it's from ${dayLabel(plate.eaten_on, today)}. add your plate from that day to see it.`
            : "foodies see each other's plates once they've posted that day."}
        </Text>
        <Button label="open camera" onPress={openCamera} style={styles.lockedButton} />
      </View>
    </View>
  );
}

async function lockedPlate(postId: string): Promise<LockedPlate | null> {
  const { data, error } = await supabase.rpc('locked_plate', { p_post: postId });
  if (!error) return ((data ?? []) as LockedPlate[])[0] ?? null;
  console.warn('Could not check the locked plate:', error.message);
  // plate_preview (20261215010100) answers the same question without the photo, if locked_plate isn't there.
  const { data: preview, error: previewError } = await supabase.rpc('plate_preview', { p_post: postId });
  if (previewError) return null;
  const found = ((preview ?? []) as { state: string; author_id: string | null; author_name: string | null; eaten_on: string | null }[])[0];
  if (found?.state !== 'locked' || !found.author_id || !found.eaten_on) return null;
  return {
    user_id: found.author_id,
    username: '',
    display_name: found.author_name,
    avatar_url: null,
    eaten_on: found.eaten_on,
  };
}

const useStyles = makeStyles((c) => ({
  fill: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: space.xxl,
  },
  lockedWrap: {
    paddingHorizontal: gutter,
    paddingTop: space.md,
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
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: c.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockedTitle: {
    ...type.title,
    color: c.text,
    textAlign: 'center',
    marginTop: space.sm,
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
}));
