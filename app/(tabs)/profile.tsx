import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { PlateArchive } from '@/components/PlateArchive';
import { ProfilePhoto } from '@/components/ProfilePhoto';
import { Tile } from '@/components/recs/kit';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { ratedCount } from '@/lib/recs';
import { supabase } from '@/lib/supabase';

export default function ProfileScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { profile, user } = useAuth();
  // undefined while loading, null when it could not be loaded.
  const [total, setTotal] = useState<number | null | undefined>(undefined);
  const [friendCount, setFriendCount] = useState<number | null | undefined>(undefined);
  const [spotCount, setSpotCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      let active = true;
      ratedCount(user.id).then(
        (count) => active && setSpotCount(count),
        () => undefined
      );
      (async () => {
        const friends = await supabase
          .from('friendships')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'accepted')
          .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`);
        if (!active) return;
        if (friends.error) {
          setError(friends.error.message.toLowerCase());
          setFriendCount((current) => (current === undefined ? null : current));
        } else {
          setError(null);
          setFriendCount(friends.count ?? 0);
        }
      })();
      return () => {
        active = false;
      };
    }, [user])
  );

  // Keep the last known count when a refresh fails.
  const onTotal = useCallback(
    (count: number | null) => setTotal((current) => count ?? (current === undefined ? null : current)),
    []
  );

  const display = profile?.display_name || profile?.username || '';
  const statsLoading = total === undefined || friendCount === undefined;

  return (
    <Screen scroll tabbed contentStyle={styles.content}>
      <View style={styles.topBar}>
        <Text style={styles.screenTitle}>you</Text>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="settings"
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
        <ProfilePhoto name={display || '?'} size={62} onError={setPhotoError} />
        <View style={styles.heroText}>
          <Text style={styles.name} numberOfLines={1}>
            {display.toLowerCase()}
          </Text>
          <Text style={styles.handle} numberOfLines={1}>
            @{profile?.username}
          </Text>
          {statsLoading ? (
            <Skeleton style={styles.stats}>
              <Bone w={58} h={11} style={styles.statBone} />
              <Bone w={66} h={11} style={styles.statBone} />
            </Skeleton>
          ) : total !== null || friendCount !== null ? (
            <View style={styles.stats}>
              {total !== null ? (
                <Text style={styles.stat}>
                  <Text style={styles.statNum}>{total}</Text> {total === 1 ? 'meal' : 'meals'}
                </Text>
              ) : null}
              {total !== null && friendCount !== null ? <Text style={styles.dot}>·</Text> : null}
              {friendCount !== null ? (
                <Text style={styles.stat}>
                  <Text style={styles.statNum}>{friendCount}</Text> {friendCount === 1 ? 'foodie' : 'foodies'}
                </Text>
              ) : null}
              {spotCount ? (
                <>
                  <Text style={styles.dot}>·</Text>
                  <Text style={styles.stat}>
                    <Text style={styles.statNum}>{spotCount}</Text> {spotCount === 1 ? 'spot' : 'spots'}
                  </Text>
                </>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>
      {photoError ? (
        <Text accessibilityRole="alert" style={[styles.error, styles.photoError]}>
          {photoError}
        </Text>
      ) : null}

      <View style={styles.tiles}>
        <Tile
          ios="checkmark.seal.fill"
          md="verified"
          title="been"
          meta={spotCount === null ? 'your ranking' : `${spotCount} ${spotCount === 1 ? 'spot' : 'spots'}`}
          onPress={() => router.push({ pathname: '/list/[id]', params: { id: 'been' } })}
        />
        <Tile ios="list.star" md="list" title="lists" meta="saved spots" onPress={() => router.push('/lists')} />
      </View>
      <View style={[styles.tiles, styles.tilesTight]}>
        <Tile ios="map.fill" md="map" title="food map" meta="where you eat most" onPress={() => router.push('/food-map')} />
        <Tile ios="sparkles" md="auto_awesome" title="recap" meta="your month in food" onPress={() => router.push('/recap')} />
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.label}>your plates</Text>
          {total ? <Text style={styles.count}>{total}</Text> : null}
        </View>

        {user ? (
          <PlateArchive
            userId={user.id}
            authorName={display}
            authorAvatar={profile?.avatar_url}
            onTotal={onTotal}
          />
        ) : null}
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
      </View>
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
  statBone: {
    marginVertical: 3,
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
  tiles: {
    flexDirection: 'row',
    gap: space.md,
  },
  tilesTight: {
    marginTop: -space.xl + space.md,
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
  error: { ...type.meta, color: c.danger },
  photoError: { marginTop: -space.md, textAlign: 'center' },
}));
