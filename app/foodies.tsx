import { useCallback, useMemo, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { EmptyNote, ErrorLine, PersonRow, StackHeader } from '@/components/recs/kit';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { TextField } from '@/components/ui/TextField';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { space } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { myFoodies, type MiniProfile } from '@/lib/recs';

const SEARCH_FROM = 8;

/** Everyone you're foodies with, from the foodies count on your profile. */
export default function FoodiesScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  // null while loading.
  const [foodies, setFoodies] = useState<MiniProfile[] | null>(null);
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      setFoodies(await myFoodies(user.id));
      setError(null);
    } catch (err) {
      setFoodies((current) => current ?? []);
      setError(errorText(err, 'could not load your foodies.'));
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^@/, '');
    if (!foodies || !q) return foodies;
    return foodies.filter(
      (f) => f.username.toLowerCase().includes(q) || (f.display_name ?? '').toLowerCase().includes(q)
    );
  }, [foodies, query]);

  const count = foodies?.length ?? 0;

  return (
    <Screen contentStyle={styles.content}>
      <FlatList
        data={shown ?? []}
        keyExtractor={(f) => f.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        style={styles.list}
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
        ListHeaderComponent={
          <View style={styles.header}>
            <StackHeader
              title="foodies"
              subtitle={foodies ? `${count} ${count === 1 ? 'foodie' : 'foodies'} in your circle` : null}
            />
            {count >= SEARCH_FROM ? (
              <TextField
                autoCapitalize="none"
                autoCorrect={false}
                value={query}
                onChangeText={setQuery}
                placeholder="search your foodies"
                returnKeyType="search"
                leading={<Icon ios="magnifyingglass" md="search" color={colors.textMuted} size={16} />}
              />
            ) : null}
            <ErrorLine text={error} />
          </View>
        }
        renderItem={({ item, index }) => <PersonRow profile={item} first={index === 0} />}
        ListEmptyComponent={
          foodies === null ? (
            <RowsSkeleton />
          ) : query.trim() && count ? (
            <EmptyNote ios="magnifyingglass" md="search" title={`no foodies match "${query.trim()}"`} />
          ) : (
            <EmptyNote
              ios="person.2"
              md="group"
              title="no foodies yet"
              body="find people in circle, or share your invite link."
            />
          )
        }
      />
    </Screen>
  );
}

function RowsSkeleton() {
  const styles = useStyles();
  return (
    <Skeleton>
      {[120, 96, 140, 104, 88].map((w, i) => (
        <View key={i} style={styles.skeletonRow}>
          <Bone w={36} h={36} r={18} />
          <View style={styles.skeletonText}>
            <Bone w={w} h={11} />
            <Bone w={w - 30} h={9} />
          </View>
        </View>
      ))}
    </Skeleton>
  );
}

const useStyles = makeStyles(() => ({
  content: {
    paddingTop: space.sm,
  },
  list: {
    flex: 1,
  },
  header: {
    gap: space.lg,
    paddingBottom: space.sm,
  },
  skeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
  },
  skeletonText: {
    gap: 6,
  },
}));
