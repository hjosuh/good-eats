import { useCallback, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { PhotoViewer, type ViewerPhoto } from '@/components/PhotoViewer';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, gutter, imageFade, radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { mealLabel, shortDate } from '@/lib/meals';
import { signPaths } from '@/lib/photos';
import { supabase } from '@/lib/supabase';

type MealTile = {
  id: string;
  foodUrl: string | null;
  selfieUrl: string | null;
  caption: string | null;
  created_at: string;
};

const GRID_GAP = 8;

export default function ProfileScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { profile, user } = useAuth();
  const [tiles, setTiles] = useState<MealTile[]>([]);
  const [total, setTotal] = useState(0);
  const [friendCount, setFriendCount] = useState(0);
  const [viewer, setViewer] = useState<ViewerPhoto | null>(null);
  const tileWidth = (useWindowDimensions().width - gutter * 2 - GRID_GAP * 2) / 3;

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      (async () => {
        const [posts, friends] = await Promise.all([
          supabase
            .from('posts')
            .select('id, food_path, selfie_path, caption, created_at', { count: 'exact' })
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(36),
          supabase
            .from('friendships')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'accepted')
            .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`),
        ]);
        const rows = posts.data ?? [];
        const urls = await signPaths(rows.flatMap((p) => [p.food_path, p.selfie_path]));
        setTiles(
          rows.map((p) => ({
            id: p.id,
            foodUrl: urls.get(p.food_path) ?? null,
            selfieUrl: p.selfie_path ? urls.get(p.selfie_path) ?? null : null,
            caption: p.caption,
            created_at: p.created_at,
          }))
        );
        setTotal(posts.count ?? 0);
        setFriendCount(friends.count ?? 0);
      })();
    }, [user])
  );

  const display = profile?.display_name || profile?.username || '';

  return (
    <Screen scroll tabbed contentStyle={styles.content}>
      <View style={styles.topBar}>
        <Text style={styles.screenTitle}>you</Text>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Settings"
          pressedScale={0.92}
          onPress={() => {
            buzz.tick();
            router.push('/settings');
          }}
          style={styles.settingsBtn}
        >
          <Icon ios="gearshape" md="settings" color={colors.text} size={20} />
        </PressableScale>
      </View>

      <View style={styles.heroCard}>
        <Avatar name={display || '?'} size={62} />
        <View style={styles.heroText}>
          <Text style={styles.name} numberOfLines={1}>
            {display.toLowerCase()}
          </Text>
          <Text style={styles.handle} numberOfLines={1}>
            @{profile?.username}
          </Text>
          <View style={styles.stats}>
            <Text style={styles.stat}>
              <Text style={styles.statNum}>{total}</Text> {total === 1 ? 'meal' : 'meals'}
            </Text>
            <Text style={styles.dot}>·</Text>
            <Text style={styles.stat}>
              <Text style={styles.statNum}>{friendCount}</Text> {friendCount === 1 ? 'friend' : 'friends'}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.label}>your plates</Text>
          {total > 0 ? <Text style={styles.count}>{total}</Text> : null}
        </View>

        {tiles.length ? (
          <View style={styles.grid}>
            {tiles.map((t) => (
              <PressableScale
                key={t.id}
                accessibilityRole="button"
                accessibilityLabel="Open meal photo"
                pressedScale={0.96}
                onPress={() => {
                  if (!t.foodUrl) return;
                  buzz.tick();
                  setViewer({
                    foodUrl: t.foodUrl,
                    selfieUrl: t.selfieUrl,
                    authorName: display,
                    meta: `${mealLabel(t.created_at)} · ${shortDate(t.created_at)}`,
                    caption: t.caption,
                  });
                }}
                style={[styles.tile, { width: tileWidth }]}
              >
                <Image
                  source={t.foodUrl ? { uri: t.foodUrl } : null}
                  style={styles.tileImage}
                  contentFit="cover"
                  transition={imageFade(150)}
                />
              </PressableScale>
            ))}
          </View>
        ) : (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIcon}>
              <Icon ios="camera.fill" md="photo_camera" color={colors.textMuted} size={20} />
            </View>
            <Text style={styles.emptyTitle}>no plates yet</Text>
            <Text style={styles.emptyCopy}>every meal you post shows up here.</Text>
            <Button
              label="Post a meal"
              size="sm"
              onPress={() => router.push('/capture')}
              style={styles.emptyBtn}
            />
          </View>
        )}
      </View>

      <PhotoViewer photo={viewer} onClose={() => setViewer(null)} />
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    paddingTop: space.sm,
    gap: space.xl,
  },
  topBar: {
    paddingTop: space.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  screenTitle: {
    ...type.display,
    color: c.text,
  },
  settingsBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    padding: space.lg + 2,
    borderRadius: radii.lg,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
  },
  heroText: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...type.title,
    color: c.text,
  },
  handle: {
    ...type.meta,
    color: c.textMuted,
  },
  stats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.xs + 2,
  },
  stat: {
    ...type.meta,
    color: c.textMuted,
  },
  statNum: {
    fontFamily: fonts.bold,
    color: c.text,
  },
  dot: {
    ...type.meta,
    color: c.textFaint,
  },
  section: {
    gap: space.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  label: {
    ...type.label,
    color: c.textMuted,
  },
  count: {
    ...type.meta,
    color: c.textFaint,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GRID_GAP,
  },
  tile: {
    aspectRatio: 4 / 5,
    borderRadius: radii.md,
    overflow: 'hidden',
    backgroundColor: c.fill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
  },
  tileImage: {
    width: '100%',
    height: '100%',
  },
  emptyCard: {
    padding: space.xl + 8,
    borderRadius: radii.lg,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
    alignItems: 'center',
    gap: space.xs + 2,
  },
  emptyIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.fill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.xs,
  },
  emptyTitle: {
    ...type.name,
    fontSize: 16,
    color: c.text,
  },
  emptyCopy: {
    ...type.meta,
    color: c.textMuted,
    textAlign: 'center',
  },
  emptyBtn: {
    marginTop: space.md,
  },
}));
