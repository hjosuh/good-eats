import { memo, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, gutter, imageFade, motion, radii, scoreTint, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { deviceLocale } from '@/lib/geocode';
import { formatDistance, usesMiles, type SpotDetails } from '@/lib/places';
import { personName, reviewPhotoUrl, type MiniProfile, type PlaceList, type ScoredPlace } from '@/lib/recs';
import { formatScore, placeTags, priceLabel, toScore } from '@/lib/scores';
import { spotKind } from '@/lib/spotKind';

const MILES = usesMiles(deviceLocale());

export function distanceLabel(km: number | null | undefined) {
  return typeof km === 'number' ? formatDistance(km * 1000, MILES) : '';
}

/** The first line of an address ("12 main st"), which is plenty in a list. */
export function shortAddress(address: string | null | undefined) {
  return (address ?? '').split(',')[0].trim().toLowerCase();
}

/** Back arrow, a big title and an optional action on the right, for pushed recs screens. */
export function StackHeader({
  title,
  subtitle,
  right,
  onBack,
}: {
  title?: string;
  subtitle?: string | null;
  right?: ReactNode;
  onBack?: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.header}>
      <View style={styles.headerBar}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="back"
          pressedScale={0.9}
          hitSlop={8}
          onPress={() => {
            if (onBack) onBack();
            else if (router.canGoBack()) router.back();
            else router.replace('/(tabs)/recs');
          }}
          style={styles.backBtn}
        >
          <Icon ios="chevron.left" md="arrow_back" color={colors.text} size={20} />
        </PressableScale>
        <View style={styles.headerRight}>{right}</View>
      </View>
      {title ? (
        <View style={styles.headerText}>
          <Text style={styles.display} numberOfLines={3}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={styles.subtitle} numberOfLines={2}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** A round icon button for header actions. */
export function IconButton({
  ios,
  md,
  label,
  onPress,
  active,
}: {
  ios: SFSymbol;
  md: AndroidSymbol;
  label: string;
  onPress: () => void;
  active?: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={active === undefined ? undefined : { selected: active }}
      pressedScale={0.9}
      hitSlop={6}
      onPress={onPress}
      style={[styles.iconBtn, active && styles.iconBtnActive]}
    >
      <Icon ios={ios} md={md} color={active ? colors.accent : colors.text} size={17} />
    </PressableScale>
  );
}

/** Section label with an optional "see all" style link. */
export function SectionTitle({ label, action, onAction }: { label: string; action?: string; onAction?: () => void }) {
  const styles = useStyles();
  return (
    <View style={styles.sectionTitle}>
      <Text style={styles.sectionLabel}>{label}</Text>
      {action && onAction ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`${action}, ${label}`}
          hitSlop={8}
          onPress={() => {
            buzz.tick();
            onAction();
          }}
        >
          <Text style={styles.sectionAction}>{action}</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

export function Section({
  label,
  action,
  onAction,
  children,
  style,
}: {
  label: string;
  action?: string;
  onAction?: () => void;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  return (
    <Animated.View entering={FadeIn.duration(motion.enter)} style={[styles.section, style]}>
      <SectionTitle label={label} action={action} onAction={onAction} />
      {children}
    </Animated.View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={style}>{children}</View>;
}

type BadgeSize = 'sm' | 'md' | 'lg';
const BADGE: Record<BadgeSize, { height: number; minWidth: number; font: number; pad: number }> = {
  sm: { height: 28, minWidth: 42, font: 16, pad: 9 },
  md: { height: 36, minWidth: 52, font: 20, pad: 11 },
  lg: { height: 56, minWidth: 82, font: 31, pad: 16 },
};

/** A score as a serif numeral in a translucent pill: saffron-tinted for great spots, outlined for good, quiet below. */
export function ScoreBadge({ score, size = 'md', caption }: { score: unknown; size?: BadgeSize; caption?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const n = toScore(score);
  const { height, minWidth, font, pad } = BADGE[size];
  const tint = scoreTint(colors);
  const great = n !== null && n >= 4;
  const good = n !== null && n >= 3;
  const fg = n === null ? colors.textFaint : good ? colors.accent : colors.textMuted;
  return (
    <View style={styles.badgeWrap} accessible accessibilityLabel={`${caption ? `${caption} ` : ''}${formatScore(n)}`}>
      <View
        style={[
          styles.badge,
          {
            height,
            minWidth,
            paddingHorizontal: pad,
            backgroundColor: great ? tint.fill : 'transparent',
            borderColor: good ? tint.edge : colors.hairline,
          },
        ]}
      >
        <Text
          maxFontSizeMultiplier={1.3}
          style={[styles.badgeText, { fontSize: font, lineHeight: Math.round(font * 1.2), color: fg }]}
        >
          {formatScore(n)}
        </Text>
      </View>
      {caption ? <Text style={styles.badgeCaption}>{caption}</Text> : null}
    </View>
  );
}

/** Which score a row leads with: yours, then your circle's, then everyone's. */
export function leadScore(place: Partial<ScoredPlace>): {
  score: number | null;
  caption: string;
} {
  const mine = toScore(place.my_score);
  if (mine !== null) return { score: mine, caption: 'you' };
  const circle = toScore(place.circle_score);
  if (circle !== null) return { score: circle, caption: 'circle' };
  return { score: toScore(place.avg_score), caption: 'avg' };
}

type RowPlace = Partial<ScoredPlace> & Partial<SpotDetails> & { id: string; name: string };

/** A spot off the explore map says what it is ("🍕 pizza"); anywhere else the cuisine people rated it as. */
function placeMeta(place: RowPlace) {
  const mapped = place.category !== undefined || place.cuisines !== undefined;
  const kind = mapped ? spotKind(place) : null;
  const what = kind
    ? [`${kind.emoji} ${kind.label}`, priceLabel(place.price)]
    : [placeTags(place.cuisine, place.price)];
  return [...what, shortAddress(place.address), distanceLabel(place.km)].filter(Boolean).join(' · ');
}

function socialLine(place: Partial<ScoredPlace>, addedBy?: string | null) {
  const parts: string[] = addedBy ? [`added by ${addedBy}`] : [];
  const circleCount = place.circle_count ?? 0;
  if (circleCount > 0) parts.push(`${circleCount} ${circleCount === 1 ? 'foodie' : 'foodies'}`);
  const count = place.rating_count ?? 0;
  if (count > 0 && count !== circleCount) parts.push(`${count} ${count === 1 ? 'rating' : 'ratings'}`);
  const reviews = place.review_count ?? 0;
  if (reviews > 0) parts.push(`${reviews} ${reviews === 1 ? 'review' : 'reviews'}`);
  if (place.want) parts.push('want to try');
  if (place.late_night) parts.push('late night');
  return parts.join(' · ');
}

/** One spot in a list: optional rank, name, what it is and where, and its lead score. */
export const PlaceRow = memo(PlaceRowView);

function PlaceRowView({
  place,
  rank,
  first,
  note,
  addedBy,
  score,
  caption,
  right,
  onPress,
}: {
  place: RowPlace;
  rank?: number;
  first?: boolean;
  note?: string | null;
  /** Who put it on a shared list. */
  addedBy?: string | null;
  score?: number | null;
  caption?: string;
  right?: ReactNode;
  onPress?: () => void;
}) {
  const styles = useStyles();
  const lead = score !== undefined ? { score, caption: caption ?? '' } : leadScore(place);
  const meta = placeMeta(place);
  const social = socialLine(place, addedBy);
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${place.name}${lead.score !== null ? `, ${lead.caption} ${formatScore(lead.score)}` : ''}`}
      pressedScale={0.985}
      onPress={() => {
        buzz.tick();
        if (onPress) onPress();
        else router.push({ pathname: '/place/[id]', params: { id: place.id } });
      }}
      style={[styles.placeRow, !first && styles.divider]}
    >
      {rank !== undefined ? <Text style={styles.rank}>{rank}</Text> : null}
      <View style={styles.rowText}>
        <Text style={styles.placeName} numberOfLines={1}>
          {place.name.toLowerCase()}
        </Text>
        {meta ? (
          <Text style={styles.meta} numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
        {note ? (
          <Text style={styles.note} numberOfLines={2}>
            “{note}”
          </Text>
        ) : null}
        {note && addedBy ? (
          <Text style={styles.faint} numberOfLines={1}>
            added by {addedBy}
          </Text>
        ) : !note && social ? (
          <Text style={styles.faint} numberOfLines={1}>
            {social}
          </Text>
        ) : null}
      </View>
      {right ?? <ScoreBadge score={lead.score} size="sm" caption={lead.caption || undefined} />}
    </PressableScale>
  );
}

export function PlaceRowsSkeleton({ count = 3 }: { count?: number }) {
  const styles = useStyles();
  return (
    <Skeleton>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[styles.placeRow, i > 0 && styles.divider]}>
          <View style={[styles.rowText, styles.skeletonText]}>
            <Bone w={[132, 104, 150][i % 3]} h={12} />
            <Bone w={[180, 140, 120][i % 3]} h={9} />
          </View>
          <Bone w={42} h={28} r={14} />
        </View>
      ))}
    </Skeleton>
  );
}

export function Chip({
  label,
  active,
  onPress,
  ios,
  md,
}: {
  label: string;
  active?: boolean;
  onPress: () => void;
  ios?: SFSymbol;
  md?: AndroidSymbol;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!active }}
      pressedScale={0.95}
      onPress={() => {
        buzz.tick();
        onPress();
      }}
      style={[styles.chip, active && styles.chipActive]}
    >
      {ios && md ? <Icon ios={ios} md={md} size={13} color={active ? colors.onAccent : colors.textMuted} /> : null}
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </PressableScale>
  );
}

/** A quiet empty state: an icon, a line of copy and maybe one action. */
export function EmptyNote({
  ios,
  md,
  title,
  body,
  action,
  onAction,
}: {
  ios: SFSymbol;
  md: AndroidSymbol;
  title: string;
  body?: string;
  action?: string;
  onAction?: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Icon ios={ios} md={md} size={18} color={colors.accent} />
      </View>
      <View style={styles.emptyText}>
        <Text style={styles.emptyTitle}>{title}</Text>
        {body ? <Text style={styles.emptyBody}>{body}</Text> : null}
      </View>
      {action && onAction ? (
        <PressableScale accessibilityRole="button" hitSlop={8} onPress={onAction}>
          <Text style={styles.sectionAction}>{action}</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

export const LIST_CARD_WIDTH = 168;

export function listTitle(list: Pick<PlaceList, 'kind' | 'title' | 'emoji'>) {
  const title = list.kind === 'want' ? 'want to try' : list.title.toLowerCase();
  return list.emoji && list.kind !== 'want' ? `${list.emoji} ${title}` : title;
}

/** A list as a tile: its cover (the latest review photo, or its emoji) with the title and count below. */
export function ListCard({ list, width = LIST_CARD_WIDTH }: { list: PlaceList; width?: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const count = list.item_count ?? 0;
  const owner = list.owner ? personName(list.owner) : null;
  const want = list.kind === 'want';
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${listTitle(list)}, ${count} ${count === 1 ? 'spot' : 'spots'}`}
      pressedScale={0.97}
      onPress={() => {
        buzz.tick();
        router.push({ pathname: '/list/[id]', params: { id: list.id } });
      }}
      style={[styles.listCard, { width }]}
    >
      <View style={styles.listCover}>
        {list.cover_photo ? (
          <Image
            source={{ uri: reviewPhotoUrl(list.cover_photo) }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={imageFade(160)}
          />
        ) : (
          <Text style={styles.listEmoji}>{list.emoji || (want ? '🔖' : '🍽️')}</Text>
        )}
        {list.featured ? (
          <View style={styles.listTag}>
            <Icon ios="sparkles" md="auto_awesome" size={10} color={colors.onAccent} />
            <Text style={styles.listTagText}>featured</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.listTitle} numberOfLines={1}>
        {list.kind === 'want' ? 'want to try' : list.title.toLowerCase()}
      </Text>
      <Text style={styles.faint} numberOfLines={1}>
        {count} {count === 1 ? 'spot' : 'spots'}
        {owner && (list.featured || list.is_member) ? ` · by ${owner}` : ''}
      </Text>
    </PressableScale>
  );
}

export function ListCardsSkeleton() {
  const styles = useStyles();
  return (
    <Skeleton style={styles.listRow}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={styles.listSkeleton}>
          <Bone w="100%" aspect={1.25} r={radii.md} />
          <Bone w={100} h={11} />
          <Bone w={56} h={9} />
        </View>
      ))}
    </Skeleton>
  );
}

/** Lists side by side, scrolling sideways past the page edges; skeleton tiles while loading. */
export function ListShelf({ lists }: { lists: PlaceList[] | null }) {
  const styles = useStyles();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.shelf}
      contentContainerStyle={styles.shelfContent}
    >
      {lists === null ? <ListCardsSkeleton /> : lists.map((list) => <ListCard key={list.id} list={list} />)}
    </ScrollView>
  );
}

/** Shortcuts side by side in one low row, split by hairlines instead of boxed. */
export function TileRow({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.tileRow}>{children}</View>;
}

/**
 * One segment of a `TileRow`: an icon and title over a line of meta. `compact` sizes tiles to their words instead
 * of evenly, so four fit across a phone without wrapping.
 */
export function Tile({
  ios,
  md,
  title,
  meta,
  first,
  compact,
  onPress,
}: {
  ios: SFSymbol;
  md: AndroidSymbol;
  title: string;
  meta: string;
  first?: boolean;
  compact?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${meta}`}
      pressedScale={0.96}
      onPress={() => {
        buzz.tick();
        onPress();
      }}
      style={[styles.tile, compact && styles.tileCompact, !first && styles.tileDivider]}
    >
      <View style={styles.tileHead}>
        <Icon ios={ios} md={md} size={13} color={colors.accent} />
        <Text
          style={[styles.tileTitle, compact && styles.tileTitleCompact]}
          {...(compact ? { numberOfLines: 1, adjustsFontSizeToFit: true, maxFontSizeMultiplier: 1.3 } : null)}
        >
          {title}
        </Text>
      </View>
      <Text
        style={styles.tileMeta}
        numberOfLines={1}
        {...(compact ? { adjustsFontSizeToFit: true, maxFontSizeMultiplier: 1.3 } : null)}
      >
        {meta}
      </Text>
    </PressableScale>
  );
}

/** A foodie with an optional line underneath and something on the right. Taps open their page. */
/** Profile stats as typographic columns: a big serif number over a tiny tracked label. */
export function StatRow({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.stats}>{children}</View>;
}

export function Stat({ value, label, onPress }: { value: number; label: string; onPress?: () => void }) {
  const styles = useStyles();
  const body = (
    <>
      <Text style={styles.statNum}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </>
  );
  if (!onPress) {
    return (
      <View style={styles.stat} accessible accessibilityLabel={`${value} ${label}`}>
        {body}
      </View>
    );
  }
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${value} ${label}, see all`}
      hitSlop={8}
      pressedScale={0.94}
      onPress={() => {
        buzz.tick();
        onPress();
      }}
      style={styles.stat}
    >
      {body}
    </PressableScale>
  );
}

export function StatRowSkeleton({ count = 3 }: { count?: number }) {
  const styles = useStyles();
  return (
    <Skeleton style={styles.stats}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={styles.stat}>
          <Bone w={28} h={22} />
          <Bone w={46} h={8} />
        </View>
      ))}
    </Skeleton>
  );
}

export function PersonRow({
  profile,
  first,
  meta,
  right,
  onPress,
}: {
  profile: Partial<MiniProfile>;
  first?: boolean;
  meta?: string | null;
  right?: ReactNode;
  onPress?: () => void;
}) {
  const styles = useStyles();
  const name = personName(profile);
  const body = (
    <>
      <Avatar name={name} path={profile.avatar_url} size={36} />
      <View style={styles.rowText}>
        <Text style={styles.personName} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {meta ?? `@${profile.username ?? ''}`}
        </Text>
      </View>
      {right}
    </>
  );
  if (!onPress && !profile.id) return <View style={[styles.personRow, !first && styles.divider]}>{body}</View>;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={name}
      pressedScale={0.985}
      onPress={() => {
        buzz.tick();
        if (onPress) onPress();
        else if (profile.id) router.push({ pathname: '/foodie/[id]', params: { id: profile.id } });
      }}
      style={[styles.personRow, !first && styles.divider]}
    >
      {body}
    </PressableScale>
  );
}

/** Up to three overlapping avatars, for "who in your circle has been". */
export function AvatarStack({ people, size = 22 }: { people: Partial<MiniProfile>[]; size?: number }) {
  const styles = useStyles();
  return (
    <View style={styles.stack}>
      {people.slice(0, 3).map((p, i) => (
        <View key={p.id ?? i} style={[styles.stackItem, { marginLeft: i ? -size / 3 : 0, borderRadius: size / 2 + 2 }]}>
          <Avatar name={personName(p)} path={p.avatar_url} size={size} />
        </View>
      ))}
    </View>
  );
}

export function ErrorLine({ text }: { text: string | null }) {
  const styles = useStyles();
  if (!text) return null;
  return (
    <Text accessibilityRole="alert" style={styles.error}>
      {text}
    </Text>
  );
}

export const useStyles = makeStyles((c) => ({
  header: {
    gap: space.md,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 36,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  headerText: {
    gap: 4,
  },
  backBtn: {
    width: 36,
    height: 36,
    marginLeft: -8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  display: {
    ...type.display,
    color: c.text,
  },
  subtitle: {
    ...type.body,
    color: c.textMuted,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: c.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnActive: {
    backgroundColor: c.accentSoft,
  },
  section: {
    gap: space.xs,
  },
  sectionTitle: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingBottom: space.xs,
  },
  sectionLabel: {
    ...type.eyebrow,
    color: c.textMuted,
  },
  sectionAction: {
    ...type.label,
    color: c.accent,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  badgeWrap: {
    alignItems: 'center',
    gap: 3,
  },
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  badgeText: {
    ...type.figure,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  badgeCaption: {
    fontFamily: fonts.semibold,
    fontSize: 8.5,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
    color: c.textFaint,
  },
  placeRow: {
    minHeight: 76,
    paddingVertical: space.md + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  rank: {
    width: 26,
    ...type.figure,
    fontSize: 19,
    color: c.textFaint,
    fontVariant: ['tabular-nums'],
  },
  rowText: {
    flex: 1,
    gap: 3,
  },
  skeletonText: {
    gap: 8,
  },
  placeName: {
    ...type.place,
    color: c.text,
  },
  personName: {
    ...type.name,
    color: c.text,
  },
  meta: {
    ...type.meta,
    color: c.textMuted,
  },
  faint: {
    ...type.meta,
    fontSize: 12,
    color: c.textFaint,
  },
  note: {
    ...type.meta,
    color: c.textMuted,
    fontStyle: 'italic',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    backgroundColor: c.fill,
  },
  chipActive: {
    backgroundColor: c.accent,
  },
  chipText: {
    ...type.label,
    color: c.textMuted,
  },
  chipTextActive: {
    color: c.onAccent,
  },
  empty: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.lg,
  },
  emptyIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: c.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    flex: 1,
    gap: 2,
  },
  emptyTitle: {
    ...type.name,
    color: c.text,
  },
  emptyBody: {
    ...type.meta,
    color: c.textMuted,
    lineHeight: 18,
  },
  listRow: {
    flexDirection: 'row',
    gap: space.md,
  },
  listSkeleton: {
    width: LIST_CARD_WIDTH,
    gap: 6,
  },
  listCard: {
    gap: 2,
  },
  listCover: {
    width: '100%',
    aspectRatio: 1.25,
    borderRadius: radii.sm,
    backgroundColor: c.fill,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  listEmoji: {
    fontSize: 40,
  },
  listTag: {
    position: 'absolute',
    left: 8,
    top: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radii.pill,
    backgroundColor: c.accent,
  },
  listTagText: {
    fontFamily: fonts.semibold,
    fontSize: 10,
    color: c.onAccent,
  },
  listTitle: {
    fontFamily: fonts.serifMedium,
    fontSize: 17,
    lineHeight: 21,
    letterSpacing: -0.15,
    color: c.text,
  },
  personRow: {
    minHeight: 58,
    paddingVertical: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  stack: {
    flexDirection: 'row',
  },
  stackItem: {
    borderWidth: 2,
    borderColor: c.bg,
  },
  error: {
    ...type.meta,
    color: c.danger,
  },
  shelf: {
    marginHorizontal: -gutter,
    flexGrow: 0,
  },
  shelfContent: {
    paddingHorizontal: gutter,
    gap: space.md,
  },
  tileRow: {
    flexDirection: 'row',
    paddingVertical: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
  },
  tile: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
  },
  tileCompact: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    paddingHorizontal: 3,
  },
  tileDivider: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: c.hairline,
  },
  tileHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  tileTitle: {
    ...type.name,
    color: c.text,
  },
  tileTitleCompact: {
    flexShrink: 1,
  },
  tileMeta: {
    ...type.meta,
    fontSize: 12,
    color: c.textMuted,
  },
  stats: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: space.xxl,
  },
  stat: {
    alignItems: 'center',
    gap: 4,
    minWidth: 48,
  },
  statNum: {
    ...type.figure,
    fontSize: 28,
    lineHeight: 32,
    color: c.text,
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    ...type.eyebrow,
    fontSize: 10,
    color: c.textMuted,
  },
}));
