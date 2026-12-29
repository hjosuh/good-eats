import { useCallback, useState } from 'react';
import { RefreshControl, Text } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { ListFormSheet } from '@/components/recs/ListFormSheet';
import { EmptyNote, ErrorLine, IconButton, ListShelf, Section, StackHeader, Tile, TileRow } from '@/components/recs/kit';
import { Screen } from '@/components/ui/Screen';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { radii, space, type } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { browseLists, myWantList, ratedCount, type PlaceList } from '@/lib/recs';

type Lists = {
  mine: PlaceList[];
  shared: PlaceList[];
  foodies: PlaceList[];
  featured: PlaceList[];
};

export default function ListsScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const [lists, setLists] = useState<Lists | null>(null);
  const [been, setBeen] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      let mine = await browseLists('mine');
      if (!mine.some((l) => l.kind === 'want')) {
        await myWantList();
        mine = await browseLists('mine');
      }
      const [foodies, featured, count] = await Promise.all([
        browseLists('foodies'),
        browseLists('featured'),
        ratedCount(user.id).catch(() => null),
      ]);
      setLists({
        mine: mine.filter((l) => l.owner_id === user.id),
        shared: mine.filter((l) => l.owner_id !== user.id),
        foodies: foodies.filter((l) => !l.is_member),
        featured,
      });
      setBeen(count);
      setError(null);
    } catch (err) {
      setLists((prev) => prev ?? { mine: [], shared: [], foodies: [], featured: [] });
      setError(errorText(err, 'could not load lists.'));
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const want = lists?.mine.find((l) => l.kind === 'want') ?? null;
  const custom = lists?.mine.filter((l) => l.kind === 'custom') ?? null;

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
      <StackHeader
        title="lists"
        subtitle="where you’ve been, where you’re going"
        right={<IconButton ios="plus" md="add" label="new list" onPress={() => setFormOpen(true)} />}
      />

      {lists === null ? (
        <Skeleton style={styles.tiles}>
          <Bone w="46%" h={40} r={radii.sm} />
          <Bone w="46%" h={40} r={radii.sm} />
        </Skeleton>
      ) : (
        <TileRow>
          <Tile
            first
            ios="checkmark.seal.fill"
            md="verified"
            title="been"
            meta={been === null ? 'your ranking' : `${been} ${been === 1 ? 'spot' : 'spots'}`}
            onPress={() => router.push({ pathname: '/list/[id]', params: { id: 'been' } })}
          />
          <Tile
            ios="bookmark.fill"
            md="bookmark"
            title="want to try"
            meta={`${want?.item_count ?? 0} ${(want?.item_count ?? 0) === 1 ? 'spot' : 'spots'}`}
            onPress={() =>
              router.push({
                pathname: '/list/[id]',
                params: { id: want?.id ?? 'want' },
              })
            }
          />
        </TileRow>
      )}
      <ErrorLine text={error} />

      <Section label="your lists" action="new" onAction={() => setFormOpen(true)}>
        {custom && !custom.length ? (
          <EmptyNote
            ios="list.star"
            md="playlist_add"
            title="make your first list"
            body="date night, best ramen, cheap eats: group spots however you like."
            action="new list"
            onAction={() => setFormOpen(true)}
          />
        ) : (
          <ListShelf lists={custom} />
        )}
      </Section>

      {lists?.shared.length ? (
        <Section label="shared with you">
          <ListShelf lists={lists.shared} />
        </Section>
      ) : null}

      {lists === null || lists.foodies.length ? (
        <Section label="from your foodies">
          <ListShelf lists={lists?.foodies ?? null} />
        </Section>
      ) : null}

      {lists === null || lists.featured.length ? (
        <Section label="featured">
          <ListShelf lists={lists?.featured ?? null} />
        </Section>
      ) : null}

      <ListFormSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSaved={(list) => {
          setLists((prev) => (prev ? { ...prev, mine: [{ ...list, item_count: 0, cover_photo: list.photo_path }, ...prev.mine] } : prev));
          router.push({ pathname: '/list/[id]', params: { id: list.id } });
        }}
      />
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    paddingTop: space.sm,
    gap: space.xl,
  },
  tiles: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: space.md,
  },
}));
