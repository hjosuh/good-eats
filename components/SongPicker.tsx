import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { TextField } from '@/components/ui/TextField';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { gutter, imageFade, radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { searchSongs } from '@/lib/music';
import type { Song } from '@/lib/postMetadata';

type Results = { status: 'idle' | 'loading' | 'ready' | 'error'; songs: Song[] };

const IDLE: Results = { status: 'idle', songs: [] };

/** Full-height sheet that searches the Apple Music catalog, in the spirit of BeReal's song picker. */
export function SongPicker({
  visible,
  onClose,
  onSelect,
}: {
  visible: boolean;
  onClose: () => void;
  onSelect: (song: Song) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [term, setTerm] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [results, setResults] = useState<Results>(IDLE);

  useEffect(() => {
    if (!visible) setTerm('');
  }, [visible]);

  useEffect(() => {
    const query = term.trim();
    if (!visible || !query) {
      setResults(IDLE);
      return;
    }
    const controller = new AbortController();
    setResults((previous) => ({ ...previous, status: 'loading' }));
    // The public search endpoint is rate limited, so wait for a pause in typing.
    const timer = setTimeout(() => {
      searchSongs(query, controller.signal).then(
        (songs) => setResults({ status: 'ready', songs }),
        () => {
          if (!controller.signal.aborted) setResults({ status: 'error', songs: [] });
        }
      );
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term, visible, attempt]);

  let empty: { icon: boolean; text: string; retry?: boolean } | null = null;
  if (results.status === 'idle') empty = { icon: true, text: 'search for the song you’re listening to.' };
  else if (results.status === 'ready' && !results.songs.length) empty = { icon: false, text: 'no songs found.' };
  else if (results.status === 'error') {
    empty = { icon: false, text: 'song search is unavailable right now.', retry: true };
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      allowSwipeDismissal
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.title}>add a song</Text>
            <Text style={styles.sub}>from apple music</Text>
          </View>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="close"
            pressedScale={0.9}
            onPress={onClose}
            style={styles.close}
          >
            <Icon ios="xmark" md="close" color={colors.text} size={15} />
          </PressableScale>
        </View>

        <View style={styles.search}>
          <TextField
            value={term}
            onChangeText={setTerm}
            autoFocus
            maxLength={80}
            placeholder="song or artist"
            accessibilityLabel="search songs"
            autoCorrect={false}
            returnKeyType="search"
            clearButtonMode="while-editing"
            leading={<Icon ios="magnifyingglass" md="search" size={15} color={colors.textFaint} />}
          />
        </View>

        <FlatList
          data={results.songs}
          keyExtractor={(song) => song.url}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.list, { paddingBottom: Math.max(insets.bottom, 16) + 16 }]}
          ListHeaderComponent={
            results.status === 'loading' && !results.songs.length ? (
              <ActivityIndicator color={colors.textMuted} style={styles.spinner} />
            ) : undefined
          }
          ListEmptyComponent={
            empty ? (
              <View style={styles.empty}>
                {empty.icon ? <Icon ios="music.note" md="music_note" size={22} color={colors.textFaint} /> : null}
                <Text style={styles.emptyText}>{empty.text}</Text>
                {empty.retry ? (
                  <Button variant="plain" size="sm" label="try again" onPress={() => setAttempt((n) => n + 1)} />
                ) : null}
              </View>
            ) : undefined
          }
          renderItem={({ item, index }) => (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={`${item.title} by ${item.artist}`}
              pressedScale={0.985}
              onPress={() => {
                buzz.tick();
                onSelect(item);
              }}
              style={[styles.row, index > 0 && styles.divider]}
            >
              <Image
                source={item.artworkUrl ? { uri: item.artworkUrl } : undefined}
                style={styles.art}
                contentFit="cover"
                transition={imageFade(120)}
              />
              <View style={styles.rowText}>
                <Text style={styles.songTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.songArtist} numberOfLines={1}>
                  {item.artist}
                </Text>
              </View>
            </PressableScale>
          )}
        />
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  root: {
    flex: 1,
    backgroundColor: c.surface,
    paddingTop: space.lg,
  },
  header: {
    paddingHorizontal: gutter,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerText: {
    flex: 1,
  },
  title: {
    ...type.title,
    color: c.text,
  },
  sub: {
    ...type.meta,
    color: c.textMuted,
    marginTop: 2,
  },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  search: {
    paddingHorizontal: gutter,
    paddingTop: space.lg,
    paddingBottom: space.sm,
  },
  list: {
    flexGrow: 1,
    paddingHorizontal: gutter,
  },
  spinner: {
    marginTop: space.xl,
  },
  empty: {
    alignItems: 'center',
    gap: space.sm,
    paddingTop: space.xxl,
    paddingHorizontal: space.lg,
  },
  emptyText: {
    ...type.body,
    color: c.textMuted,
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    height: 64,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  art: {
    width: 44,
    height: 44,
    borderRadius: radii.sm - 4,
    backgroundColor: c.fill,
  },
  rowText: {
    flex: 1,
  },
  songTitle: {
    ...type.name,
    fontSize: 16,
    color: c.text,
  },
  songArtist: {
    ...type.meta,
    color: c.textMuted,
    marginTop: 1,
  },
}));
