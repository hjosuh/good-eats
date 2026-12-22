import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { TextField } from '@/components/ui/TextField';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { radii, space, type } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { searchPlaces } from '@/lib/geocode';
import { buzz } from '@/lib/haptics';
import type { PlaceHit, Point } from '@/lib/places';
import { ensurePlace } from '@/lib/recs';
import { userPoint } from '@/lib/userLocation';

export type PickedSpot = { id: string; name: string; address: string | null };

const DEBOUNCE_MS = 300;

/** Search for a spot by name and pick it. The search box hides once `full` is true. */
export function SpotPicker({
  picked,
  onPick,
  onRemove,
  full,
  placeholder = 'search for a spot',
}: {
  picked: PickedSpot[];
  onPick: (spot: PickedSpot) => void;
  onRemove: (id: string) => void;
  full?: boolean;
  placeholder?: string;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  const [near, setNear] = useState<Point | null>(null);
  const [hits, setHits] = useState<PlaceHit[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    userPoint('open').then((r) => r.ok && setNear(r.point));
  }, []);

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setHits(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchPlaces(term, near, controller.signal)
        .then((found) => !controller.signal.aborted && setHits(found.filter((h) => !!h.ref).slice(0, 6)))
        .catch((err) => {
          if (controller.signal.aborted) return;
          setHits([]);
          setError(errorText(err, 'search is unavailable right now.'));
        });
    }, DEBOUNCE_MS);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query, near]);

  async function pick(hit: PlaceHit) {
    if (busy || !hit.ref) return;
    setBusy(hit.ref);
    setError(null);
    try {
      const id = await ensurePlace(hit);
      buzz.tick();
      if (!picked.some((p) => p.id === id)) onPick({ id, name: hit.name, address: hit.address });
      setQuery('');
      setHits(null);
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not add that spot.'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={styles.wrap}>
      {picked.map((spot) => (
        <View key={spot.id} style={styles.picked}>
          <Icon ios="mappin.and.ellipse" md="place" size={16} color={colors.accent} />
          <View style={styles.flex}>
            <Text style={styles.name} numberOfLines={1}>
              {spot.name.toLowerCase()}
            </Text>
            {spot.address ? (
              <Text style={styles.meta} numberOfLines={1}>
                {spot.address.toLowerCase()}
              </Text>
            ) : null}
          </View>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={`remove ${spot.name}`}
            hitSlop={10}
            onPress={() => onRemove(spot.id)}
          >
            <Icon ios="xmark" md="close" size={14} color={colors.textMuted} />
          </PressableScale>
        </View>
      ))}
      {full ? null : (
        <>
          <TextField
            value={query}
            onChangeText={(t) => {
              setQuery(t);
              setError(null);
            }}
            placeholder={placeholder}
            autoCorrect={false}
            returnKeyType="search"
            leading={<Icon ios="magnifyingglass" md="search" size={16} color={colors.textMuted} />}
          />
          {hits?.length ? (
            <View style={styles.hits}>
              {hits.map((hit, i) => (
                <PressableScale
                  key={hit.ref}
                  accessibilityRole="button"
                  accessibilityLabel={`add ${hit.name}`}
                  pressedScale={0.985}
                  onPress={() => pick(hit)}
                  style={[styles.hit, i > 0 && styles.divider]}
                >
                  <View style={styles.flex}>
                    <Text style={styles.name} numberOfLines={1}>
                      {hit.name.toLowerCase()}
                    </Text>
                    {hit.address ? (
                      <Text style={styles.meta} numberOfLines={1}>
                        {hit.address.toLowerCase()}
                      </Text>
                    ) : null}
                  </View>
                  {busy === hit.ref ? (
                    <Text style={styles.meta}>adding…</Text>
                  ) : (
                    <Icon ios="plus" md="add" size={16} color={colors.accent} />
                  )}
                </PressableScale>
              ))}
            </View>
          ) : hits && query.trim().length >= 2 && !error ? (
            <Text style={styles.meta}>no spots by that name nearby</Text>
          ) : null}
        </>
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: {
    gap: space.sm,
  },
  flex: {
    flex: 1,
    gap: 2,
  },
  picked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    minHeight: 54,
    borderRadius: radii.md,
    backgroundColor: c.card,
  },
  hits: {
    borderRadius: radii.md,
    backgroundColor: c.card,
    paddingHorizontal: space.md,
  },
  hit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 52,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  name: {
    ...type.name,
    color: c.text,
  },
  meta: {
    ...type.meta,
    color: c.textMuted,
  },
  error: {
    ...type.meta,
    color: c.danger,
  },
}));
