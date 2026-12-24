// Good Eats wrapped: play the year as a full-screen story, or open any month you posted in as a card to share.
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { Chip, EmptyNote, ErrorLine, StackHeader } from '@/components/recs/kit';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen, useContentWidth } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { Shade, usePhotosSettled } from '@/components/wrapped/art';
import { CARD_RATIO, RecapCard } from '@/components/wrapped/RecapCard';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, gutter, imageFade, radii, space, storyInks, type } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import { signedSource } from '@/lib/imageSource';
import { localDate } from '@/lib/meals';
import { reportError } from '@/lib/monitoring';
import { periodLabel, postedPeriods, shortPeriodLabel, type RecapKind, type RecapPeriod } from '@/lib/recap';
import { shareView } from '@/lib/shareView';
import { loadMonthStory, loadPostedDays, loadPosterPhoto, type MonthStory } from '@/lib/wrapped';

/**
 * Your year in food as a story, and each month as a card. Only periods you posted in are offered.
 * Deliberately no streaks or "missed days": the app is about meals, not guilt.
 */
export default function RecapScreen() {
  const styles = useStyles();
  const { user } = useAuth();
  const userId = user?.id;
  const today = localDate();
  const [kind, setKind] = useState<RecapKind>('year');
  const [picked, setPicked] = useState<Partial<Record<RecapKind, string>>>({});
  const [days, setDays] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      let alive = true;
      setError(null);
      loadPostedDays(userId)
        .then((loaded) => {
          if (alive) setDays(loaded);
        })
        .catch((err) => {
          if (alive) setError(errorText(err, 'could not load your wrapped.'));
        });
      return () => {
        alive = false;
      };
    }, [userId])
  );

  const periods = days ? postedPeriods(days, kind) : [];
  const current = periods.find((entry) => entry.period.start === picked[kind]) ?? periods[0];

  return (
    <Screen scroll contentStyle={styles.content}>
      <StackHeader title="wrapped" />
      <ErrorLine text={error} />
      {!days ? (
        error ? null : (
          <Skeleton style={styles.skeleton}>
            <Bone h={44} r={radii.md} />
            <Bone h={420} r={radii.xl} />
          </Skeleton>
        )
      ) : !current ? (
        <EmptyNote
          ios="sparkles"
          md="auto_awesome"
          title="nothing to wrap yet"
          body="post what you eat and your year fills itself in."
          action="post a meal"
          onAction={() => router.push('/capture')}
        />
      ) : (
        <>
          <Segmented
            options={[
              { value: 'year', label: 'year' },
              { value: 'month', label: 'months' },
            ]}
            value={kind}
            onChange={setKind}
          />
          {periods.length > 1 ? (
            <ScrollView
              key={kind}
              horizontal
              showsHorizontalScrollIndicator={false}
              accessibilityLabel={kind === 'year' ? 'years you posted in' : 'months you posted in'}
              style={styles.chips}
              contentContainerStyle={styles.chipRow}
            >
              {periods.map(({ period }) => (
                <Chip
                  key={period.start}
                  label={shortPeriodLabel(period, today)}
                  active={period.start === current.period.start}
                  onPress={() => setPicked((p) => ({ ...p, [kind]: period.start }))}
                />
              ))}
            </ScrollView>
          ) : null}
          {kind === 'year' && userId ? (
            <YearCover key={current.period.start} userId={userId} period={current.period} year={periodLabel(current.period)} plates={current.plates} />
          ) : userId ? (
            <MonthCard key={current.period.start} userId={userId} period={current.period} />
          ) : null}
        </>
      )}
    </Screen>
  );
}

/** The story's poster, over the year's latest plate. Tapping it plays the year. */
function YearCover({ userId, period, year, plates }: { userId: string; period: RecapPeriod; year: string; plates: number }) {
  const styles = useStyles();
  const [photo, setPhoto] = useState<string | null>(null);
  const { kind, start, end } = period;
  useEffect(() => {
    let alive = true;
    loadPosterPhoto(userId, { kind, start, end })
      .then((url) => {
        if (alive) setPhoto(url);
      })
      // The poster is fine in plain teal.
      .catch((err) => reportError(err, { where: 'wrapped poster' }));
    return () => {
      alive = false;
    };
  }, [userId, kind, start, end]);
  const open = (at?: 'card') => router.push({ pathname: '/wrapped/[year]', params: at ? { year, at } : { year } });
  return (
    <>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`play your ${year} wrapped, ${plates} ${plates === 1 ? 'plate' : 'plates'}`}
        pressedScale={0.98}
        onPress={() => {
          buzz.tick();
          open();
        }}
        style={styles.poster}
      >
        {photo ? (
          <>
            <Image source={signedSource(photo)} style={StyleSheet.absoluteFill} contentFit="cover" transition={imageFade(200)} />
            <Shade height="80%" />
          </>
        ) : null}
        <Text style={styles.posterLead}>
          {plates.toLocaleString()} {plates === 1 ? 'plate' : 'plates'}, one story
        </Text>
        <Text style={styles.posterYear}>{year}</Text>
        <Text style={styles.posterTitle}>
          wrapped<Text style={styles.posterDot}>.</Text>
        </Text>
        <View style={styles.play}>
          <Icon ios="play.fill" md="play_arrow" size={16} color={storyInks.teal.bg} />
          <Text style={styles.playText}>play</Text>
        </View>
      </PressableScale>
      <Button label="skip to the share card" variant="plain" size="sm" onPress={() => open('card')} />
    </>
  );
}

function MonthCard({ userId, period }: { userId: string; period: RecapPeriod }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { profile } = useAuth();
  const width = useContentWidth() - gutter * 2;
  const [story, setStory] = useState<MonthStory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const card = useRef<ComponentRef<typeof View>>(null);
  const { watch, settled } = usePhotosSettled();
  const { kind, start, end } = period;

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      setError(null);
      loadMonthStory(userId, { kind, start, end })
        .then((loaded) => {
          if (alive) setStory(loaded);
        })
        .catch((err) => {
          if (alive) setError(errorText(err, 'could not build your recap.'));
        });
      return () => {
        alive = false;
      };
    }, [userId, kind, start, end])
  );

  async function share() {
    setSharing(true);
    setError(null);
    try {
      await settled();
      await shareView(card, 'share your wrapped');
      buzz.success();
    } catch (err) {
      setError(errorText(err, 'could not share your recap.'));
    } finally {
      setSharing(false);
    }
  }

  return (
    <>
      <ErrorLine text={error} />
      {story ? (
        <>
          <View pointerEvents={sharing ? 'none' : 'auto'}>
            <RecapCard
              ref={card}
              watch={watch}
              story={story}
              period={period}
              width={width}
              name={(profile?.display_name || profile?.username || '').trim().split(/\s+/)[0].toLowerCase()}
              handle={profile?.username}
            />
          </View>
          {story.days.filter((day) => day.photo).length > 1 ? <Text style={styles.hint}>tap a day to put it on the cover</Text> : null}
          {Platform.OS !== 'web' ? (
            <Button
              label="share this month"
              loading={sharing}
              onPress={share}
              icon={<Icon ios="square.and.arrow.up" md="ios_share" size={16} color={colors.onAccent} />}
            />
          ) : null}
        </>
      ) : error ? null : (
        <Skeleton>
          <Bone h={width * CARD_RATIO} r={radii.xl} />
        </Skeleton>
      )}
    </>
  );
}

const ink = storyInks.photo;

const useStyles = makeStyles((colors) => ({
  content: {
    gap: space.lg,
  },
  hint: {
    ...type.meta,
    textAlign: 'center',
    color: colors.textMuted,
  },
  skeleton: {
    gap: space.lg,
  },
  chips: {
    flexGrow: 0,
    marginHorizontal: -gutter,
  },
  chipRow: {
    gap: space.sm,
    paddingHorizontal: gutter,
  },
  poster: {
    aspectRatio: 0.82,
    minHeight: 420,
    padding: space.xl,
    justifyContent: 'flex-end',
    borderRadius: radii.xl,
    backgroundColor: storyInks.teal.bg,
    overflow: 'hidden',
  },
  posterLead: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: ink.soft,
  },
  posterYear: {
    fontFamily: fonts.serifMedium,
    fontSize: 104,
    lineHeight: 108,
    letterSpacing: -4.5,
    color: ink.text,
  },
  posterTitle: {
    fontFamily: fonts.serifMedium,
    fontSize: 36,
    lineHeight: 42,
    letterSpacing: -0.9,
    color: ink.text,
  },
  posterDot: {
    color: ink.pop,
  },
  play: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 44,
    marginTop: space.xl,
    paddingLeft: 16,
    paddingRight: 20,
    borderRadius: radii.pill,
    backgroundColor: ink.text,
  },
  playText: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: storyInks.teal.bg,
  },
}));
