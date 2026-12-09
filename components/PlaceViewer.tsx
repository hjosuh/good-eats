import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PlaceMap } from '@/components/PlaceMap';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { canShowMap } from '@/lib/mapsSupport';
import { openInMaps } from '@/lib/openMaps';
import { isPinned, type Place } from '@/lib/places';

// Degrees across: about a few city blocks around the spot.
const PREVIEW_SPAN = 0.008;

/**
 * Bottom sheet with a small map of where a plate was eaten and a button to open it in the Maps app. Rated spots also
 * get a "view spot" button; `onViewSpot` runs once the sheet has fully closed.
 */
export function PlaceViewer({
  place,
  open,
  onClose,
  onViewSpot,
}: {
  place: Place;
  open: boolean;
  onClose: () => void;
  onViewSpot?: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [error, setError] = useState<string | null>(null);
  const viewing = useRef(false);
  const { lat, lng } = place;
  const focus = useMemo(() => (lat !== null && lng !== null ? { lat, lng, span: PREVIEW_SPAN } : null), [lat, lng]);

  useEffect(() => {
    if (!open) setError(null);
  }, [open]);

  async function openMaps() {
    setError(null);
    buzz.tick();
    try {
      await openInMaps(place);
    } catch {
      setError('could not open maps.');
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      onClosed={() => {
        if (!viewing.current) return;
        viewing.current = false;
        onViewSpot?.();
      }}
    >
      {focus && canShowMap && isPinned(place) ? (
        <View style={styles.preview}>
          <PlaceMap focus={focus} pin={{ lat: place.lat, lng: place.lng }} preview style={StyleSheet.absoluteFill} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`open ${place.name} in maps`}
            onPress={openMaps}
            style={StyleSheet.absoluteFill}
          />
        </View>
      ) : null}

      <View style={styles.text}>
        <Text style={styles.name} numberOfLines={2}>
          {place.name}
        </Text>
        {place.address ? (
          <Text style={styles.address} numberOfLines={3}>
            {place.address}
          </Text>
        ) : null}
      </View>

      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}

      <View style={styles.actions}>
        {onViewSpot ? (
          <Button
            label="view spot"
            variant="secondary"
            onPress={() => {
              buzz.tick();
              viewing.current = true;
              onClose();
            }}
            icon={<Icon ios="star" md="star" size={16} color={colors.text} />}
          />
        ) : null}
        <Button
          label={focus ? 'open in maps' : 'search in maps'}
          onPress={openMaps}
          icon={<Icon ios="map" md="map" size={17} color={colors.onAccent} />}
        />
      </View>
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  preview: {
    height: 188,
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: c.fill,
    marginBottom: space.lg,
  },
  text: {
    gap: 2,
    marginBottom: space.lg,
  },
  name: {
    ...type.title,
    color: c.text,
  },
  address: {
    ...type.body,
    color: c.textMuted,
  },
  error: {
    ...type.meta,
    color: c.danger,
    marginBottom: space.sm,
  },
  actions: {
    gap: space.sm,
  },
}));
