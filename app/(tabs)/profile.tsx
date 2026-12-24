import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { PlateArchive } from '@/components/PlateArchive';
import { ProfilePhoto } from '@/components/ProfilePhoto';
import { Stat, StatRow, StatRowSkeleton, Tile, TileRow } from '@/components/recs/kit';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { ratedCount, helpfulLine, reviewerStats } from '@/lib/recs';
import { supabase } from '@/lib/supabase';

export default function ProfileScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { profile, user } = useAuth();
  // undefined while loading, null when it could not be loaded.
  const [total, setTotal] = useState<number | null | undefined>(undefined);
  const [friendCount, setFriendCount] = useState<number | null | undefined>(undefined);
  const [spotCount, setSpotCount] = useState<number | null>(null);
  const [helpful, setHelpful] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      let active = true;
      reviewerStats(user.id).then(
        (stats) => active && setHelpful(helpfulLine(stats)),
        () => undefined
      );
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

  const header = (
    <>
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

      <View style={styles.hero}>
        <ProfilePhoto name={display || '?'} size={84} onError={setPhotoError} />
        <View style={styles.heroText}>
          <Text style={styles.name} numberOfLines={1}>
            {display.toLowerCase()}
          </Text>
          <Text style={styles.handle} numberOfLines={1}>
            @{profile?.username}
          </Text>
        </View>
        {statsLoading ? (
          <View style={styles.statsWrap}>
            <StatRowSkeleton />
          </View>
        ) : total !== null || friendCount !== null ? (
          <View style={styles.statsWrap}>
            <StatRow>
              {total !== null ? <Stat value={total} label={total === 1 ? 'meal' : 'meals'} /> : null}
              {friendCount !== null ? (
                <Stat
                  value={friendCount}
                  label={friendCount === 1 ? 'foodie' : 'foodies'}
                  onPress={() => router.push('/foodies')}
                />
              ) : null}
              {spotCount ? <Stat value={spotCount} label={spotCount === 1 ? 'spot' : 'spots'} /> : null}
            </StatRow>
            {helpful ? <Text style={styles.helpful}>{helpful}</Text> : null}
          </View>
        ) : null}
      </View>
      {photoError ? (
        <Text accessibilityRole="alert" style={[styles.error, styles.photoError]}>
          {photoError}
        </Text>
      ) : null}

      <TileRow>
        <Tile
          first
          stacked
          ios="checkmark.seal.fill"
          md="verified"
          title="been"
          meta={spotCount === null ? 'your ranking' : `${spotCount} ${spotCount === 1 ? 'spot' : 'spots'}`}
          onPress={() => router.push({ pathname: '/list/[id]', params: { id: 'been' } })}
        />
        <Tile
          stacked
          ios="list.star"
          md="list"
          title="lists"
          meta="saved spots"
          onPress={() => router.push('/lists')}
        />
        <Tile
          stacked
          ios="map.fill"
          md="map"
          title="food map"
          meta="top spots"
          onPress={() => router.push('/food-map')}
        />
        <Tile
          stacked
          ios="sparkles"
          md="auto_awesome"
          title="wrapped"
          meta="your year"
          onPress={() => router.push('/wrapped')}
        />
      </TileRow>
    </>
  );

  if (!user) return <Screen scroll tabbed contentStyle={styles.content}>{header}</Screen>;

  return (
    <PlateArchive
      header={header}
      title={
        <View style={styles.sectionHeader}>
          <Text style={styles.label}>your plates</Text>
          {total ? <Text style={styles.count}>{total}</Text> : null}
        </View>
      }
      footer={
        error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null
      }
      userId={user.id}
      authorName={display}
      authorAvatar={profile?.avatar_url}
      onTotal={onTotal}
    />
  );
}

/** A big serif number over a tiny tracked label. */
const useStyles = makeStyles((c) => ({
  helpful: {
    ...type.meta,
    color: c.textMuted,
    textAlign: 'center',
    marginTop: space.sm,
  },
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
    marginRight: -8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hero: {
    alignItems: 'center',
    gap: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.xs,
  },
  heroText: {
    alignItems: 'center',
    gap: 2,
  },
  name: {
    ...type.title,
    fontSize: 28,
    lineHeight: 33,
    color: c.text,
  },
  handle: {
    ...type.meta,
    color: c.textMuted,
  },
  statsWrap: {
    marginTop: space.xs,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    ...type.eyebrow,
    color: c.textMuted,
  },
  count: {
    ...type.meta,
    color: c.textFaint,
  },
  error: { ...type.meta, color: c.danger },
  photoError: { marginTop: -space.md, textAlign: 'center' },
}));
