import { useMemo, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { PlaceViewer } from '@/components/PlaceViewer';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { songPreviewsSupported, useSongPreview } from '@/contexts/SongPreviewContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, imageFade, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { errorText } from '@/lib/copy';
import { placeOfPost } from '@/lib/places';
import { appleMusicUrl } from '@/lib/postMetadata';
import type { Post } from '@/lib/types';

type MetadataPost = Pick<
  Post,
  | 'location_name'
  | 'location_lat'
  | 'location_lng'
  | 'location_address'
  | 'apple_music_url'
  | 'apple_music_title'
  | 'apple_music_artist'
  | 'apple_music_artwork_url'
  | 'place_id'
>;

/**
 * Where a plate was eaten and what was playing. The place opens on a map (and, for rated spots, the spot's page); the
 * song opens in Apple Music. A speaker button beside the song mutes or unmutes every song preview, the same switch as
 * the one in settings. `onLeave` closes whatever modal this is shown in before navigating away.
 */
export function PostMetadata({ post, onLeave }: { post: MetadataPost; onLeave?: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const preview = useSongPreview();
  const [error, setError] = useState<string | null>(null);
  const [placeOpen, setPlaceOpen] = useState(false);
  const { location_name, location_address, location_lat, location_lng } = post;
  const place = useMemo(
    () => placeOfPost({ location_name, location_address, location_lat, location_lng }),
    [location_name, location_address, location_lat, location_lng]
  );

  if (!place && !post.apple_music_url) return null;

  async function openSong() {
    setError(null);
    buzz.tick();
    try {
      const url = appleMusicUrl(post.apple_music_url ?? '');
      if (url) await Linking.openURL(url);
    } catch (err) {
      setError(errorText(err, 'could not open apple music.'));
    }
  }

  return (
    <View style={styles.outer}>
      <View style={styles.line}>
        <View style={styles.row}>
          {place ? (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={`show ${place.name} on the map`}
              pressedScale={0.97}
              onPress={() => {
                buzz.tick();
                setPlaceOpen(true);
              }}
              hitSlop={6}
              style={styles.item}
            >
              <Icon ios="mappin.and.ellipse" md="place" size={13} color={colors.accent} />
              <Text style={styles.link} numberOfLines={1}>
                {place.name}
              </Text>
            </PressableScale>
          ) : null}

          {place && post.apple_music_url ? <Text style={styles.dot}>·</Text> : null}

          {post.apple_music_url ? (
            <PressableScale
              accessibilityRole="link"
              accessibilityLabel={`open ${post.apple_music_title || 'song'} in apple music`}
              pressedScale={0.97}
              onPress={openSong}
              hitSlop={6}
              style={styles.item}
            >
              {post.apple_music_artwork_url ? (
                <Image
                  source={{ uri: post.apple_music_artwork_url }}
                  style={styles.art}
                  contentFit="cover"
                  transition={imageFade(120)}
                />
              ) : (
                <Icon ios="music.note" md="music_note" size={13} color={colors.accent} />
              )}
              <Text style={styles.link} numberOfLines={1}>
                {post.apple_music_title || 'apple music'}
                {post.apple_music_artist ? <Text style={styles.artist}> · {post.apple_music_artist}</Text> : null}
              </Text>
            </PressableScale>
          ) : null}
        </View>

        {post.apple_music_url && songPreviewsSupported ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={preview.muted ? 'unmute song previews' : 'mute song previews'}
            pressedScale={0.88}
            hitSlop={8}
            onPress={() => {
              buzz.tick();
              preview.toggleMuted();
            }}
            style={[styles.sound, preview.muted && styles.soundMuted]}
          >
            <Icon
              ios={preview.muted ? 'speaker.slash.fill' : 'speaker.wave.2.fill'}
              md={preview.muted ? 'volume_off' : 'volume_up'}
              size={15}
              color={preview.muted ? colors.textMuted : colors.accent}
            />
          </PressableScale>
        ) : null}
      </View>

      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}

      {place ? (
        <PlaceViewer
          place={place}
          open={placeOpen}
          onClose={() => setPlaceOpen(false)}
          onViewSpot={
            post.place_id
              ? () => {
                  const id = post.place_id as string;
                  onLeave?.();
                  router.push({ pathname: '/place/[id]', params: { id } });
                }
              : undefined
          }
        />
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  outer: {
    gap: space.xs,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space.sm,
    rowGap: 4,
  },
  sound: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.accentSoft,
  },
  soundMuted: {
    backgroundColor: c.fill,
  },
  item: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dot: {
    ...type.meta,
    color: c.textFaint,
  },
  link: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: c.accent,
    flexShrink: 1,
  },
  artist: {
    color: c.textMuted,
  },
  art: {
    width: 18,
    height: 18,
    borderRadius: 4,
    backgroundColor: c.fill,
  },
  error: {
    ...type.meta,
    color: c.danger,
  },
}));
