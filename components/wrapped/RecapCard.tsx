import type { ComponentRef, Ref } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { makeStyles } from '@/contexts/ThemeContext';
import { brand, fonts, imageFade, radii, space, type } from '@/constants/theme';
import { signedSource } from '@/lib/imageSource';
import type { Recap } from '@/lib/recap';

/** A month in food as one teal card, made to be shared as a picture. */
export function RecapCard({
  ref,
  recap,
  photo,
  label,
  name,
}: {
  ref?: Ref<ComponentRef<typeof View>>;
  recap: Recap;
  photo: string | null;
  label: string;
  name: string;
}) {
  const styles = useStyles();
  const lines = recapLines(recap);
  return (
    <View ref={ref} collapsable={false} style={styles.card}>
      <View style={styles.cardTop}>
        <Text style={styles.cardBrand}>
          good eats<Text style={styles.cardDot}>.</Text>
        </Text>
        <Text style={styles.cardPeriod}>{label}</Text>
      </View>

      <View>
        <Text style={styles.bigNumber}>{recap.plates}</Text>
        <Text style={styles.bigLabel}>
          {recap.plates === 1 ? 'plate' : 'plates'}
          {name ? ` from ${name}` : ''}
        </Text>
      </View>

      <View style={styles.statGrid}>
        <Stat value={`${recap.days}`} label={`of ${recap.daysSoFar} days posted`} />
        <Stat value={`${recap.spots}`} label={recap.spots === 1 ? 'spot' : 'spots'} />
        <Stat value={`${recap.newSpots}`} label={recap.newSpots === 1 ? 'new spot' : 'new spots'} />
        <Stat value={`${recap.lateNights}`} label={recap.lateNights === 1 ? 'late night' : 'late nights'} />
      </View>

      {lines.length ? (
        <View style={styles.lines}>
          {lines.map((line) => (
            <View key={line.label} style={styles.line}>
              <Text style={styles.lineLabel}>{line.label}</Text>
              <Text style={styles.lineValue} numberOfLines={1}>
                {line.value}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {photo && recap.mostLoved ? (
        <View style={styles.loved}>
          <Image source={signedSource(photo)} style={styles.lovedPhoto} contentFit="cover" transition={imageFade(150)} />
          <View style={styles.lovedText}>
            <Text style={styles.lineLabel}>most loved plate</Text>
            <Text style={styles.lovedValue}>
              {recap.mostLoved.responses} {recap.mostLoved.responses === 1 ? 'response' : 'reactions & comments'}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function recapLines(recap: Recap) {
  const lines: { label: string; value: string }[] = [];
  if (recap.topSpot) lines.push({ label: 'your spot', value: `${recap.topSpot.name.toLowerCase()} · ${recap.topSpot.count}×` });
  if (recap.topMeal) lines.push({ label: 'your meal', value: `${recap.topMeal.meal} · ${recap.topMeal.count}×` });
  if (recap.topWeekday) lines.push({ label: 'big days', value: recap.topWeekday.day });
  if (recap.topCompanion) lines.push({ label: 'ate most with', value: recap.topCompanion.name });
  return lines;
}

function Stat({ value, label }: { value: string; label: string }) {
  const styles = useStyles();
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${value} ${label}`}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel} numberOfLines={2}>
        {label}
      </Text>
    </View>
  );
}

const ON = brand.onTeal;
const ON_SOFT = brand.onTealSoft;
const ON_FAINT = brand.onTealPanel;

const useStyles = makeStyles(() => ({
  // The card is always the app icon's teal, so a shared recap looks the same from light and dark mode.
  card: {
    padding: space.xl,
    gap: space.xl,
    borderRadius: radii.xl,
    backgroundColor: brand.teal,
    overflow: 'hidden',
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  cardBrand: {
    fontFamily: fonts.heavy,
    fontSize: 18,
    letterSpacing: -0.8,
    color: ON,
  },
  cardDot: {
    color: brand.tealDot,
  },
  cardPeriod: {
    ...type.label,
    color: ON_SOFT,
  },
  bigNumber: {
    fontFamily: fonts.heavy,
    fontSize: 72,
    lineHeight: 76,
    letterSpacing: -3,
    color: ON,
  },
  bigLabel: {
    fontFamily: fonts.semibold,
    fontSize: 17,
    color: ON_SOFT,
  },
  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  stat: {
    flexBasis: '47%',
    flexGrow: 1,
    padding: space.md,
    borderRadius: radii.md,
    backgroundColor: ON_FAINT,
    gap: 2,
  },
  statValue: {
    fontFamily: fonts.bold,
    fontSize: 24,
    letterSpacing: -0.8,
    color: ON,
  },
  statLabel: {
    ...type.meta,
    color: ON_SOFT,
  },
  lines: {
    gap: space.sm,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: space.md,
    paddingBottom: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: brand.onTealRule,
  },
  lineLabel: {
    ...type.meta,
    color: ON_SOFT,
  },
  lineValue: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: ON,
    flexShrink: 1,
    textAlign: 'right',
  },
  lovedValue: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: ON,
  },
  loved: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  lovedPhoto: {
    width: 64,
    height: 64,
    borderRadius: radii.md,
    backgroundColor: ON_FAINT,
  },
  lovedText: {
    flex: 1,
    gap: 2,
  },
}));
