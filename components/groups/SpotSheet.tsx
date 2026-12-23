import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { SpotRow } from '@/components/SpotRow';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import { TextField } from '@/components/ui/TextField';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { space, type } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { searchPlaces } from '@/lib/geocode';
import { buzz } from '@/lib/haptics';
import type { PinnedPlace, PlaceHit } from '@/lib/places';
import { ensurePlace } from '@/lib/recs';
import { useNearbySpots } from '@/lib/useNearbySpots';

export type PickedSpot = { id: string; name: string; address: string | null };

const DEBOUNCE_MS = 300;

/**
 * Finds a spot: the closest ones first, then whatever is searched for. It closes once `max` spots are picked, so a
 * plan's one spot takes one tap and a poll can gather several.
 */
export function SpotSheet({
  open,
  title,
  picked,
  max,
  onPick,
  onRemove,
  onClose,
}: {
  open: boolean;
  title: string;
  picked: PickedSpot[];
  max: number;
  onPick: (spot: PickedSpot) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const nearby = useNearbySpots(open, 'open');
  const near = nearby.point;
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<PlaceHit[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Which saved spot each search result turned into, to tick the ones already picked.
  const [saved, setSaved] = useState<Record<string, string>>({});
  // Goes up each time the sheet opens or closes, so a spot still saving from before is dropped.
  const visit = useRef(0);
  const term = query.trim();

  useEffect(() => {
    visit.current += 1;
    setBusy(null);
    if (!open) return;
    setQuery('');
    setHits(null);
    setError(null);
  }, [open]);

  useEffect(() => {
    setHits(null);
    if (term.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchPlaces(term, near, controller.signal)
        .then((found) => !controller.signal.aborted && setHits(found.filter((h) => !!h.ref)))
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
  }, [term, near]);

  async function toggle(place: PinnedPlace) {
    if (busy || !place.ref) return;
    const known = saved[place.ref];
    if (known && picked.some((p) => p.id === known)) {
      buzz.tick();
      onRemove(known);
      return;
    }
    const mine = visit.current;
    setBusy(place.ref);
    setError(null);
    try {
      const ref = place.ref;
      const id = await ensurePlace(place);
      // Closed while it was saving: they changed their mind.
      if (visit.current !== mine) return;
      setSaved((s) => ({ ...s, [ref]: id }));
      buzz.tick();
      const isNew = !picked.some((p) => p.id === id);
      if (isNew) onPick({ id, name: place.name, address: place.address });
      if (picked.length + (isNew ? 1 : 0) >= max) onClose();
      else setQuery('');
    } catch (err) {
      if (visit.current !== mine) return;
      buzz.error();
      setError(errorText(err, 'could not add that spot.'));
    } finally {
      if (visit.current === mine) setBusy(null);
    }
  }

  const searching = term.length >= 2;
  const list: PinnedPlace[] = searching ? hits ?? [] : nearby.spots.filter((s) => !!s.ref);

  return (
    <Sheet open={open} onClose={onClose}>
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        {max > 1 ? (
          <Button label={picked.length ? `done · ${picked.length}` : 'done'} size="sm" variant="plain" onPress={onClose} />
        ) : null}
      </View>
      <TextField
        tone="raised"
        value={query}
        onChangeText={(t) => {
          setQuery(t);
          setError(null);
        }}
        placeholder="search spots"
        accessibilityLabel="search spots"
        maxLength={80}
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="while-editing"
        leading={<Icon ios="magnifyingglass" md="search" size={15} color={colors.textFaint} />}
      />
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <ScrollView style={styles.list} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {searching && !hits ? (
          <ActivityIndicator color={colors.textMuted} style={styles.spinner} />
        ) : list.length ? (
          <>
            {searching ? null : <Text style={styles.label}>nearby</Text>}
            {list.map((place, i) => {
              const id = saved[place.ref!];
              const on = !!id && picked.some((p) => p.id === id);
              return (
                <SpotRow
                  key={place.ref}
                  place={place}
                  from={near}
                  first={i === 0}
                  onPress={() => toggle(place)}
                  right={
                    busy === place.ref ? (
                      <ActivityIndicator color={colors.textMuted} size="small" />
                    ) : on ? (
                      <Icon ios="checkmark" md="check" size={15} color={colors.accent} />
                    ) : null
                  }
                />
              );
            })}
          </>
        ) : error ? null : (
          <Text style={styles.empty}>{searching ? 'no spots by that name.' : 'search for a spot by name.'}</Text>
        )}
      </ScrollView>
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 34,
    marginBottom: space.sm,
  },
  title: {
    ...type.title,
    color: c.text,
  },
  // Holds its height while results come and go, and gives way when the keyboard leaves little room.
  list: {
    height: 340,
    flexGrow: 0,
    flexShrink: 1,
    marginTop: space.sm,
  },
  label: {
    ...type.meta,
    color: c.textFaint,
    marginTop: space.sm,
  },
  spinner: {
    marginTop: space.xl,
  },
  empty: {
    ...type.meta,
    color: c.textMuted,
    textAlign: 'center',
    marginTop: space.xl,
  },
  error: {
    ...type.meta,
    color: c.danger,
    marginTop: space.sm,
  },
}));
