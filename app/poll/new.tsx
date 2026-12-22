import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { FoodiePicker } from '@/components/groups/FoodiePicker';
import { FormBar, useFormStyles } from '@/components/groups/FormBar';
import { SpotPicker, type PickedSpot } from '@/components/groups/SpotPicker';
import { Chip, ErrorLine } from '@/components/recs/kit';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { errorText } from '@/lib/copy';
import { createPoll, loadPlaceBase } from '@/lib/groups';
import { buzz } from '@/lib/haptics';
import type { MiniProfile } from '@/lib/recs';
import { UUID } from '@/lib/scores';
import { DEFAULT_QUESTION, POLL_HOURS, POLL_MAX_SPOTS, POLL_MIN_SPOTS, QUESTION_MAX } from '@/lib/together';

const HOUR_LABELS: Record<(typeof POLL_HOURS)[number], string> = { 2: '2 hours', 6: '6 hours', 24: 'a day', 72: '3 days' };

export default function NewPoll() {
  const styles = useFormStyles();
  const { place } = useLocalSearchParams<{ place?: string }>();
  const [question, setQuestion] = useState('');
  const [spots, setSpots] = useState<PickedSpot[]>([]);
  const [foodies, setFoodies] = useState<MiniProfile[]>([]);
  const [hours, setHours] = useState<(typeof POLL_HOURS)[number]>(24);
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

  const missing =
    spots.length < POLL_MIN_SPOTS
      ? `add ${POLL_MIN_SPOTS - spots.length} more spot${POLL_MIN_SPOTS - spots.length === 1 ? '' : 's'}`
      : !foodies.length
        ? 'pick who’s voting'
        : null;

  return (
    <Screen scroll contentStyle={styles.content}>
      <FormBar title="new poll" action="send" ready={ready} busy={busy} onSubmit={submit} />

      <View style={styles.block}>
        <Text style={styles.label}>ask</Text>
        <TextField
          value={question}
          onChangeText={setQuestion}
          placeholder={DEFAULT_QUESTION}
          maxLength={QUESTION_MAX}
          returnKeyType="done"
        />
      </View>

      <View style={styles.block}>
        <Text style={styles.label}>
          spots · {spots.length}/{POLL_MAX_SPOTS}
        </Text>
        <SpotPicker
          picked={spots}
          full={spots.length >= POLL_MAX_SPOTS}
          onPick={(s) => setSpots((cur) => [...cur, s].slice(0, POLL_MAX_SPOTS))}
          onRemove={(id) => setSpots((cur) => cur.filter((s) => s.id !== id))}
          placeholder="add a spot to vote on"
        />
      </View>

      <View style={styles.block}>
        <Text style={styles.label}>who’s voting</Text>
        <FoodiePicker
          picked={foodies}
          onChange={setFoodies}
          title="who’s voting?"
          subtitle="they get a push and can vote until the poll closes."
        />
      </View>

      <View style={styles.block}>
        <Text style={styles.label}>voting closes in</Text>
        <View style={styles.chips}>
          {POLL_HOURS.map((h) => (
            <Chip key={h} label={HOUR_LABELS[h]} active={hours === h} onPress={() => setHours(h)} />
          ))}
        </View>
      </View>

      {missing ? <Text style={styles.hint}>{missing}</Text> : null}
      <ErrorLine text={error} />
    </Screen>
  );
}
