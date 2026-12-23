import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { FoodiePicker } from '@/components/groups/FoodiePicker';
import { FormBar, FormTitle, PickedSpotRow, useFormStyles } from '@/components/groups/FormBar';
import { FormRow } from '@/components/groups/FormRow';
import { SpotSheet, type PickedSpot } from '@/components/groups/SpotSheet';
import { ErrorLine } from '@/components/recs/kit';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { errorText } from '@/lib/copy';
import { createPoll, loadPlaceBase } from '@/lib/groups';
import { buzz } from '@/lib/haptics';
import type { MiniProfile } from '@/lib/recs';
import { UUID } from '@/lib/scores';
import { DEFAULT_QUESTION, POLL_HOURS, POLL_MAX_SPOTS, POLL_MIN_SPOTS, QUESTION_MAX } from '@/lib/together';

const HOUR_LABELS: Record<(typeof POLL_HOURS)[number], string> = { 2: '2 hours', 6: '6 hours', 24: 'a day', 72: '3 days' };
const CLOSES = POLL_HOURS.map((h) => ({ value: String(h), label: HOUR_LABELS[h] }));

export default function NewPoll() {
  const styles = useFormStyles();
  const { place } = useLocalSearchParams<{ place?: string }>();
  const [question, setQuestion] = useState('');
  const [spots, setSpots] = useState<PickedSpot[]>([]);
  const [foodies, setFoodies] = useState<MiniProfile[]>([]);
  const [hours, setHours] = useState<(typeof POLL_HOURS)[number]>(24);
  const [spotsOpen, setSpotsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!place || !UUID.test(place)) return;
    loadPlaceBase(place)
      .then((p) => p && setSpots((cur) => (cur.some((s) => s.id === p.id) ? cur : [{ id: p.id, name: p.name, address: p.address }, ...cur])))
      .catch(() => {});
  }, [place]);

  const ready = spots.length >= POLL_MIN_SPOTS && spots.length <= POLL_MAX_SPOTS && foodies.length > 0;

  async function submit() {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const id = await createPoll(
        question.trim() || DEFAULT_QUESTION,
        spots.map((s) => s.id),
        foodies.map((f) => f.id),
        hours
      );
      buzz.success();
      router.replace({ pathname: '/poll/[id]', params: { id } });
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not start the poll.'));
      setBusy(false);
    }
  }

  return (
    <Screen scroll sheet contentStyle={styles.content}>
      <FormBar title="new poll" action="send" ready={ready} busy={busy} onSubmit={submit} />

      <FormTitle
        value={question}
        onChangeText={setQuestion}
        placeholder={DEFAULT_QUESTION}
        maxLength={QUESTION_MAX}
      />

      <View>
        {spots.map((s, i) => (
          <PickedSpotRow
            key={s.id}
            spot={s}
            first={i === 0}
            onRemove={() => setSpots((cur) => cur.filter((c) => c.id !== s.id))}
          />
        ))}
        {spots.length < POLL_MAX_SPOTS ? (
          <FormRow
            first={!spots.length}
            ios="plus"
            md="add"
            label={spots.length ? 'add another spot' : 'add spots'}
            placeholder={spots.length < POLL_MIN_SPOTS ? `${POLL_MIN_SPOTS} to ${POLL_MAX_SPOTS}` : undefined}
            onPress={() => setSpotsOpen(true)}
          />
        ) : null}
        <FoodiePicker
          picked={foodies}
          onChange={setFoodies}
          title="who’s voting?"
          subtitle="they get a push and can vote until the poll closes."
        />
      </View>

      <View style={styles.block}>
        <Text style={styles.label}>voting closes in</Text>
        <Segmented
          options={CLOSES}
          value={String(hours)}
          onChange={(h) => setHours(Number(h) as (typeof POLL_HOURS)[number])}
        />
      </View>
      <ErrorLine text={error} />

      <SpotSheet
        open={spotsOpen}
        title="add spots"
        picked={spots}
        max={POLL_MAX_SPOTS}
        onPick={(s) => setSpots((cur) => [...cur, s].slice(0, POLL_MAX_SPOTS))}
        onRemove={(id) => setSpots((cur) => cur.filter((s) => s.id !== id))}
        onClose={() => setSpotsOpen(false)}
      />
    </Screen>
  );
}
