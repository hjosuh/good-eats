import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { FoodiePicker } from '@/components/groups/FoodiePicker';
import { FormBar, useFormStyles } from '@/components/groups/FormBar';
import { SpotPicker, type PickedSpot } from '@/components/groups/SpotPicker';
import { WhenPicker } from '@/components/groups/WhenPicker';
import { ErrorLine } from '@/components/recs/kit';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { useAuth } from '@/contexts/AuthContext';
import { errorText } from '@/lib/copy';
import { createPlan, loadPlaceBase, loadPoll } from '@/lib/groups';
import { buzz } from '@/lib/haptics';
import { myFoodies, type MiniProfile } from '@/lib/recs';
import { UUID } from '@/lib/scores';
import { QUESTION_MAX, defaultPlanTime } from '@/lib/together';

export default function NewPlan() {
  const styles = useFormStyles();
  const { user } = useAuth();
  const { place, poll } = useLocalSearchParams<{ place?: string; poll?: string }>();
  const [title, setTitle] = useState('');
  const [spot, setSpot] = useState<PickedSpot | null>(null);
  const [when, setWhen] = useState(defaultPlanTime);
  const [foodies, setFoodies] = useState<MiniProfile[]>([]);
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
    <Screen scroll contentStyle={styles.content}>
      <FormBar title="new plan" action="send" ready={ready} busy={busy} onSubmit={submit} />

      <View style={styles.block}>
        <Text style={styles.label}>what’s the plan</Text>
        <TextField
          value={title}
          onChangeText={setTitle}
          placeholder={spot ? `dinner at ${spot.name.toLowerCase()}` : 'friday dinner'}
          maxLength={QUESTION_MAX}
          returnKeyType="done"
        />
      </View>

      <View style={styles.block}>
        <Text style={styles.label}>where</Text>
        <SpotPicker
          picked={spot ? [spot] : []}
          full={!!spot}
          onPick={setSpot}
          onRemove={() => setSpot(null)}
          placeholder="search for a spot (optional)"
        />
      </View>

      <View style={styles.block}>
        <Text style={styles.label}>when</Text>
        <WhenPicker value={when} onChange={setWhen} />
      </View>

      <View style={styles.block}>
        <Text style={styles.label}>who</Text>
        <FoodiePicker
          picked={foodies}
          onChange={setFoodies}
          title="who’s coming?"
          subtitle="they get a push and can say going, maybe or out."
        />
      </View>

      {!foodies.length ? <Text style={styles.hint}>pick at least one foodie</Text> : null}
      <ErrorLine text={error} />
    </Screen>
  );
}
