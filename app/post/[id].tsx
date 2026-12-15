import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { PostViewer } from '@/components/PostViewer';
import { EmptyNote, StackHeader } from '@/components/recs/kit';
import { Screen } from '@/components/ui/Screen';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { space } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { dayLabel, localDate } from '@/lib/meals';
import { photosForPosts } from '@/lib/posts';
import { UUID } from '@/lib/scores';
import { supabase } from '@/lib/supabase';
import { POST_TAGS, type Post, type PostWithPhotos } from '@/lib/types';

type State =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'locked'; name: string; eatenOn: string }
  | { status: 'error'; message: string }
  | { status: 'ready'; post: PostWithPhotos };

function leave() {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)');
}

/** One plate, opened from a comment or reaction notification. */
export default function PostScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const postId = typeof id === 'string' && UUID.test(id) ? id.toLowerCase() : null;
  const [state, setState] = useState<State>({ status: postId ? 'loading' : 'missing' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!postId) {
      setState({ status: 'missing' });
      return;
    }
    let alive = true;
    setState({ status: 'loading' });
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
          // A foodie's plate from a day you haven't posted yet is hidden, not gone: say how to see it.
          const { data: preview } = await supabase.rpc('plate_preview', { p_post: postId });
          const found = (Array.isArray(preview) ? preview[0] : preview) as
            | { state: string; author_name: string | null; eaten_on: string | null }
            | null;
          if (alive) {
            setState(
              found?.state === 'locked' && found.eaten_on
                ? { status: 'locked', name: (found.author_name || 'your foodie').toLowerCase(), eatenOn: found.eaten_on }
                : { status: 'missing' }
            );
          }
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
  }, [postId, attempt]);

  // Coming back from posting unlocks the plate, so a locked one checks again.
  const lockedRef = useRef(false);
  lockedRef.current = state.status === 'locked';
  useFocusEffect(
    useCallback(() => {
      if (lockedRef.current) setAttempt((n) => n + 1);
    }, [])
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
      ) : state.status === 'error' ? (
        <EmptyNote
          ios="exclamationmark.triangle.fill"
          md="warning"
          title={state.message}
          action="try again"
          onAction={() => setAttempt((n) => n + 1)}
        />
      ) : state.status === 'locked' ? (
        <EmptyNote
          ios="lock.fill"
          md="lock"
          title={`post to see ${state.name}'s plate`}
          body={
            state.eatenOn === localDate()
              ? 'your circle sees plates once you’ve posted that day too.'
              : `it’s from ${dayLabel(state.eatenOn, localDate()).toLowerCase()}. add a plate for that day to see it.`
          }
          action={state.eatenOn === localDate() ? 'open camera' : 'add a plate for that day'}
          onAction={() =>
            router.push({
              pathname: '/capture',
              params: { then: 'back', ...(state.eatenOn === localDate() ? {} : { date: state.eatenOn }) },
            })
          }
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

const useStyles = makeStyles(() => ({
  fill: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: space.xxl,
  },
}));
