import { Fragment, useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Card, ErrorLine, StackHeader } from '@/components/recs/kit';
import { MyPlusOnesSheet } from '@/components/groups/MyPlusOnesSheet';
import { PlusOnes } from '@/components/groups/PlusOnes';
import { WhoCameSheet } from '@/components/groups/WhoCameSheet';
import { TagFoodiesSheet } from '@/components/TagFoodiesSheet';
import { Avatar } from '@/components/ui/Avatar';
import { useSafetySheet } from '@/components/SafetySheet';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { imageFade, radii, space, type } from '@/constants/theme';
import { confirmDestructive } from '@/lib/confirm';
import { errorText } from '@/lib/copy';
import {
  answerPlan,
  deletePlan,
  endPlan,
  inviteToPlan,
  loadPlan,
  planPlates,
  setMyPlusOnes,
  type Plan,
  type PlanMember,
} from '@/lib/groups';
import { buzz } from '@/lib/haptics';
import { signedSource } from '@/lib/imageSource';
import { openInMaps } from '@/lib/openMaps';
import { UUID } from '@/lib/scores';
import { GROUP_MAX_FOODIES, planCountLabel, planOver, planStarted, type PlanStatus } from '@/lib/together';
import type { PostWithPhotos } from '@/lib/types';

type Answer = Exclude<PlanStatus, 'invited'>;
const ANSWERS: { value: Answer; label: string }[] = [
  { value: 'going', label: 'going' },
  { value: 'maybe', label: 'maybe' },
  { value: 'out', label: 'can’t' },
];
const GROUPS: { status: PlanStatus; label: string }[] = [
  { status: 'going', label: 'going' },
  { status: 'maybe', label: 'maybe' },
  { status: 'invited', label: 'hasn’t answered' },
  { status: 'out', label: 'can’t make it' },
];

const PERSON_ROW = 44;
const FACE = 32;

function whenLabel(iso: string) {
  const d = new Date(iso);
  const day = d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return `${day} · ${time}`.toLowerCase();
}

export default function PlanScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [plan, setPlan] = useState<Plan | null | undefined>(undefined);
  const [plates, setPlates] = useState<PostWithPhotos[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [marking, setMarking] = useState(false);
  const [bringing, setBringing] = useState(false);

  // Reporting takes you out of the plan, and blocking whoever made it is a reason to leave the screen too.
  const safety = useSafetySheet(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/manage');
  });

  const load = useCallback(async () => {
    if (!id || !UUID.test(id)) {
      setPlan(null);
      return;
    }
    try {
      const next = await loadPlan(id);
      setPlan(next);
      setError(null);
      // Plates show up once the day has come: the plan's shared memory.
      if (next && new Date(next.starts_at).getTime() - 3 * 3600_000 < Date.now()) {
        planPlates(next).then(setPlates, () => {});
      }
    } catch (err) {
      setPlan((cur) => cur ?? null);
      setError(errorText(err, 'could not load this plan.'));
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  if (plan === undefined) {
    return (
      <Screen contentStyle={styles.content}>
        <StackHeader />
        <Skeleton style={styles.content}>
          <Bone w={220} h={26} />
          <Bone w="100%" h={80} r={radii.md} />
          <Bone w="100%" h={44} r={radii.md} />
        </Skeleton>
      </Screen>
    );
  }

  if (!plan || !user) {
    return (
      <Screen contentStyle={styles.content}>
        <StackHeader />
        <Text style={styles.muted}>{error ?? 'this plan is gone, or you’re not in it.'}</Text>
      </Screen>
    );
  }

  const me = user.id;
  const mine = plan.creator_id === me;
  const creator = plan.members.find((m) => m.id === plan.creator_id);
  const creatorName = creator?.display_name || creator?.username || 'this foodie';
  const you = plan.members.find((m) => m.id === me);
  const myStatus = you?.status ?? 'invited';
  const spot = plan.place;
  const ended = !!plan.ended_at;
  const started = planStarted(plan);
  const over = planOver(plan);
  const came = plan.members.filter((m) => m.attended);
  const planner = (m: PlanMember) => m.id === plan.creator_id;
  // A planner who missed their own plan can still have sent people. Those are listed with whoever came.
  const strays = came.some(planner) ? [] : (creator?.plus_ones ?? []);
  const headcount = plan.members.reduce((sum, m) => sum + m.plus_ones.length, came.length);
  const groups = ended
    ? [
        { label: 'came', people: [...came.filter(planner), ...came.filter((m) => !planner(m))], strays },
        { label: 'didn’t make it', people: plan.members.filter((m) => !m.attended), strays: [] },
      ]
    : GROUPS.map(({ status, label }) => ({ label, people: plan.members.filter((m) => m.status === status), strays: [] }));

  async function answer(status: Answer) {
    if (!plan) return;
    buzz.tick();
    const before = plan;
    setPlan({ ...plan, members: plan.members.map((m) => (m.id === me ? { ...m, status } : m)) });
    try {
      await answerPlan(plan.id, me, status);
    } catch (err) {
      buzz.error();
      setPlan(before);
      setError(errorText(err, 'your answer did not save.'));
    }
  }

  async function invite(ids: string[]) {
    setInviting(false);
    if (!plan || !ids.length) return;
    try {
      await inviteToPlan(plan.id, ids);
      buzz.success();
      load();
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not invite them.'));
    }
  }

  async function saveWhoCame(ids: string[], plusOnes: string[]) {
    if (!plan) return;
    await endPlan(plan.id, ids, plusOnes);
    buzz.success();
    setMarking(false);
    load();
  }

  async function saveMyPlusOnes(names: string[]) {
    if (!plan) return;
    await setMyPlusOnes(plan.id, names);
    buzz.success();
    setBringing(false);
    load();
  }

  function remove() {
    if (!plan) return;
    const [title, body] = started
      ? ['delete this plan?', 'it disappears for everyone in it, and won’t count in anyone’s wrapped.']
      : ['cancel this plan?', 'it disappears for everyone in it.'];
    confirmDestructive(title, body, started ? 'delete plan' : 'cancel plan', async () => {
      try {
        await deletePlan(plan.id);
        buzz.success();
        if (router.canGoBack()) router.back();
        else router.replace('/(tabs)/manage');
      } catch (err) {
        setError(errorText(err, started ? 'could not delete the plan.' : 'could not cancel the plan.'));
      }
    });
  }

  return (
    <Screen
      scroll
      contentStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.textMuted}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }
    >
      <StackHeader
        title={plan.title.toLowerCase()}
        subtitle={whenLabel(plan.starts_at)}
        right={
          mine ? null : (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="report or block"
              hitSlop={10}
              pressedScale={0.9}
              onPress={() => safety.open({ type: 'plan', id: plan.id, userId: plan.creator_id, name: creatorName })}
            >
              <Icon ios="ellipsis" md="more_horiz" size={20} color={colors.text} />
            </PressableScale>
          )
        }
      />
      <ErrorLine text={error} />

      {spot ? (
        <Card style={styles.spot}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={`open ${spot.name}`}
            pressedScale={0.985}
            onPress={() => router.push({ pathname: '/place/[id]', params: { id: spot.id } })}
            style={styles.spotRow}
          >
            <Icon ios="mappin.and.ellipse" md="place" size={18} color={colors.accent} />
            <View style={styles.flex}>
              <Text style={styles.name} numberOfLines={1}>
                {spot.name.toLowerCase()}
              </Text>
              {spot.address ? (
                <Text style={styles.muted} numberOfLines={1}>
                  {spot.address.toLowerCase()}
                </Text>
              ) : null}
            </View>
            <Icon ios="chevron.right" md="chevron_right" size={14} color={colors.textFaint} />
          </PressableScale>
          <Button
            label="directions"
            size="sm"
            variant="secondary"
            onPress={() => openInMaps(spot).catch(() => setError('could not open maps.'))}
          />
        </Card>
      ) : null}

      {mine && started && !ended ? (
        <View style={styles.block}>
          <Text style={styles.label}>all done eating?</Text>
          <Button label="end plan" onPress={() => setMarking(true)} />
        </View>
      ) : null}

      {over ? null : (
        <View style={styles.block}>
          <Text style={styles.label}>are you in?</Text>
          {myStatus === 'invited' ? (
            <View style={styles.answers}>
              {ANSWERS.map((a) => (
                <Button
                  key={a.value}
                  label={a.label}
                  size="sm"
                  variant={a.value === 'going' ? 'primary' : 'secondary'}
                  style={styles.answer}
                  onPress={() => answer(a.value)}
                />
              ))}
            </View>
          ) : (
            <Segmented options={ANSWERS} value={myStatus} onChange={answer} />
          )}
        </View>
      )}

      <View style={styles.block}>
        <View style={styles.labelRow}>
          <Text style={styles.label}>
            {ended ? `${headcount} came` : planCountLabel(plan.members.map((m) => m.status))}
          </Text>
          {ended && mine ? (
            <PressableScale accessibilityRole="button" hitSlop={8} onPress={() => setMarking(true)}>
              <Text style={styles.link}>edit who came</Text>
            </PressableScale>
          ) : you?.attended ? (
            <PressableScale accessibilityRole="button" hitSlop={8} onPress={() => setBringing(true)}>
              <Text style={styles.link}>{you.plus_ones.length ? 'edit your plus ones' : 'add a plus one'}</Text>
            </PressableScale>
          ) : null}
          {!over && plan.members.length <= GROUP_MAX_FOODIES ? (
            <PressableScale accessibilityRole="button" hitSlop={8} onPress={() => setInviting(true)}>
              <Text style={styles.link}>invite more</Text>
            </PressableScale>
          ) : null}
        </View>
        <Card>
          {groups.map(({ label, people, strays }) => {
            if (!people.length && !strays.length) return null;
            return (
              <View key={label} style={styles.group}>
                <Text style={styles.groupLabel}>{label}</Text>
                {people.map((m) => {
                  const name = (m.display_name || m.username).toLowerCase();
                  return (
                    <Fragment key={m.id}>
                      <PressableScale
                        accessibilityRole="button"
                        accessibilityLabel={name}
                        pressedScale={0.985}
                        disabled={m.id === me}
                        onPress={() => router.push({ pathname: '/foodie/[id]', params: { id: m.id } })}
                        style={styles.person}
                      >
                        <Avatar name={name} path={m.avatar_url} size={FACE} />
                        <Text style={styles.personName} numberOfLines={1}>
                          {m.id === me ? 'you' : name}
                          {m.id === plan.creator_id ? ' · planner' : ''}
                        </Text>
                      </PressableScale>
                      {m.attended ? (
                        <PlusOnes
                          names={m.plus_ones}
                          broughtBy={m.id === me ? 'you' : name}
                          face={FACE}
                          above={(PERSON_ROW - FACE) / 2 + space.xs}
                        />
                      ) : null}
                    </Fragment>
                  );
                })}
                {strays.length ? <PlusOnes names={strays} broughtBy={mine ? 'you' : creatorName.toLowerCase()} /> : null}
              </View>
            );
          })}
        </Card>
      </View>

      {plates.length ? (
        <View style={styles.block}>
          <Text style={styles.label}>the plates from that day</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.plates}>
            {plates.map((p) => {
              const uri = p.foodThumbUrl ?? p.foodUrl;
              return (
                <PressableScale
                  key={p.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${p.profiles?.display_name ?? 'a foodie'}'s plate`}
                  onPress={() => router.push({ pathname: '/post/[id]', params: { id: p.id } })}
                >
                  {uri ? (
                    <Image source={signedSource(uri)} style={styles.plate} contentFit="cover" transition={imageFade(150)} />
                  ) : (
                    <View style={styles.plate} />
                  )}
                </PressableScale>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {plan.poll_id ? (
        <PressableScale
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/poll/[id]', params: { id: plan.poll_id as string } })}
        >
          <Text style={styles.link}>see the poll this came from</Text>
        </PressableScale>
      ) : null}

      {mine ? (
        <View style={styles.footer}>
          <Button label={started ? 'delete plan' : 'cancel plan'} variant="danger" onPress={remove} />
        </View>
      ) : null}

      <TagFoodiesSheet
        open={inviting}
        selected={[]}
        title="invite more foodies"
        subtitle="they get a push and can answer going, maybe or can’t."
        max={Math.max(0, GROUP_MAX_FOODIES + 1 - plan.members.length)}
        exclude={plan.members.map((m) => m.id)}
        onClose={() => setInviting(false)}
        onDone={(picked) => invite(picked.map((p) => p.id))}
      />
      <WhoCameSheet open={marking} plan={plan} me={me} onClose={() => setMarking(false)} onSave={saveWhoCame} />
      {you ? <MyPlusOnesSheet open={bringing} you={you} onClose={() => setBringing(false)} onSave={saveMyPlusOnes} /> : null}
      {safety.sheet}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    gap: space.lg,
  },
  flex: {
    flex: 1,
    gap: 2,
  },
  muted: {
    ...type.meta,
    color: c.textMuted,
  },
  spot: {
    gap: space.md,
  },
  spotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  name: {
    ...type.name,
    color: c.text,
  },
  block: {
    gap: space.sm,
  },
  answers: {
    flexDirection: 'row',
    gap: space.sm,
  },
  answer: {
    flex: 1,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  label: {
    ...type.label,
    color: c.textMuted,
  },
  link: {
    ...type.meta,
    color: c.accent,
  },
  group: {
    gap: space.xs,
    paddingVertical: space.sm,
  },
  groupLabel: {
    ...type.eyebrow,
    color: c.textFaint,
  },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: PERSON_ROW,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  personName: {
    ...type.body,
    color: c.text,
    flex: 1,
  },
  plates: {
    gap: space.sm,
  },
  plate: {
    width: 120,
    height: 150,
    borderRadius: radii.md,
    backgroundColor: c.fill,
  },
  footer: {
    marginTop: space.lg,
  },
}));
