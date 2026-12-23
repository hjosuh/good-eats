import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { FoodiePicker } from '@/components/groups/FoodiePicker';
import { FormBar, FormTitle, useFormStyles } from '@/components/groups/FormBar';
import { FormRow } from '@/components/groups/FormRow';
import { PlanWhenSheet } from '@/components/groups/PlanWhenSheet';
import { SpotSheet, type PickedSpot } from '@/components/groups/SpotSheet';
import { ErrorLine } from '@/components/recs/kit';
import { Screen } from '@/components/ui/Screen';
import { useAuth } from '@/contexts/AuthContext';
import { errorText } from '@/lib/copy';
import { createPlan, loadPlaceBase, loadPoll } from '@/lib/groups';
import { buzz } from '@/lib/haptics';
import { myFoodies, type MiniProfile } from '@/lib/recs';
import { UUID } from '@/lib/scores';
import { QUESTION_MAX, defaultPlanTime, planWhen } from '@/lib/together';

export default function NewPlan() {
  const styles = useFormStyles();
  const { user } = useAuth();
  const { place, poll } = useLocalSearchParams<{ place?: string; poll?: string }>();
  const [title, setTitle] = useState('');
  const [spot, setSpot] = useState<PickedSpot | null>(null);
  const [when, setWhen] = useState(defaultPlanTime);
  const [foodies, setFoodies] = useState<MiniProfile[]>([]);
  const [sheet, setSheet] = useState<'where' | 'when' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pollId = poll && UUID.test(poll) ? poll : null;

  useEffect(() => {
    if (!place || !UUID.test(place)) return;
    loadPlaceBase(place)
      .then((p) => p && setSpot({ id: p.id, name: p.name, address: p.address }))
      .catch(() => {});
  }, [place]);

  // A plan made from a poll starts with the poll's people who are your foodies.
  useEffect(() => {
    if (!pollId || !user) return;
    Promise.all([loadPoll(pollId), myFoodies(user.id)])
      .then(([p, mine]) => {
        const friends = new Set(mine.map((f) => f.id));
        if (p) setFoodies(p.members.filter((m) => friends.has(m.id)));
      })
      .catch(() => {});
  }, [pollId, user]);

  const name = title.trim() || (spot ? `dinner at ${spot.name.toLowerCase()}` : '');
  const ready = !!name && foodies.length > 0;

  async function submit() {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const id = await createPlan({
        title: name.slice(0, QUESTION_MAX),
        placeId: spot?.id ?? null,
        startsAt: when,
        memberIds: foodies.map((f) => f.id),
        pollId,
      });
      buzz.success();
      router.replace({ pathname: '/plan/[id]', params: { id } });
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not make the plan.'));
      setBusy(false);
    }
  }

  return (
    <Screen scroll sheet contentStyle={styles.content}>
      <FormBar title="new plan" action="send" ready={ready} busy={busy} onSubmit={submit} />

      <FormTitle
        value={title}
        onChangeText={setTitle}
        placeholder={spot ? `dinner at ${spot.name.toLowerCase()}` : 'what’s the plan?'}
        maxLength={QUESTION_MAX}
      />

      <View>
        <FormRow
          first
          ios="calendar"
          md="calendar_today"
          label="when"
          value={planWhen(when)}
          onPress={() => setSheet('when')}
        />
        <FormRow
          ios="mappin.and.ellipse"
          md="place"
          label="where"
          value={spot?.name.toLowerCase()}
          placeholder="optional"
          clearLabel="remove spot"
          onPress={() => setSheet('where')}
          onClear={() => setSpot(null)}
        />
        <FoodiePicker
          picked={foodies}
          onChange={setFoodies}
          title="who’s coming?"
          subtitle="they get a push and can say going, maybe or out."
        />
      </View>
      <ErrorLine text={error} />

      <PlanWhenSheet
        open={sheet === 'when'}
        value={when}
        onClose={() => setSheet(null)}
        onDone={(at) => {
          setWhen(at);
          setSheet(null);
        }}
      />
      <SpotSheet
        open={sheet === 'where'}
        title="where to?"
        // Picking again swaps the spot, so the sheet always starts with none.
        picked={[]}
        max={1}
        onPick={setSpot}
        onRemove={() => setSpot(null)}
        onClose={() => setSheet(null)}
      />
    </Screen>
  );
}
