import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles } from '@/contexts/ThemeContext';
import { space, type } from '@/constants/theme';
import { deviceLocale } from '@/lib/geocode';
import { distanceMeters, formatDistance, usesMiles, type PinnedPlace, type Point } from '@/lib/places';

const MILES = usesMiles(deviceLocale());

/** One place in a search or nearby list: its name, then how far away it is and its address. */
export function SpotRow({
  place,
  from,
  first,
  right,
  onPress,
}: {
  place: Pick<PinnedPlace, 'name' | 'address' | 'lat' | 'lng'>;
  /** Where the person is, to say how far the place is. */
  from?: Point | null;
  first?: boolean;
  right?: ReactNode;
  onPress: () => void;
}) {
  const styles = useStyles();
  const away = from ? distanceMeters(from, place) : null;
  const detail = [away === null ? '' : formatDistance(away, MILES), place.address ?? ''].filter(Boolean).join(' · ');
  const spoken = [
    place.name,
    away === null ? '' : `${formatDistance(away, MILES, true)} away`,
    place.address ?? '',
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={spoken}
      pressedScale={0.985}
      onPress={onPress}
      style={[styles.row, !first && styles.divider]}
    >
      <View style={styles.text}>
        <Text style={styles.name} numberOfLines={1}>
          {place.name.toLowerCase()}
        </Text>
        {detail ? (
          <Text style={styles.detail} numberOfLines={1}>
            {detail.toLowerCase()}
          </Text>
        ) : null}
      </View>
      {right}
    </PressableScale>
  );
}

const useStyles = makeStyles((c) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 54,
    paddingVertical: space.sm,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  text: {
    flex: 1,
    gap: 1,
  },
  name: {
    ...type.name,
    color: c.text,
  },
  detail: {
    ...type.meta,
    color: c.textMuted,
  },
}));
