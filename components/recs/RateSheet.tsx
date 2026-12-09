import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { RatingSlider } from '@/components/recs/RatingSlider';
import { makeStyles } from '@/contexts/ThemeContext';
import { space, type } from '@/constants/theme';
import { SCORE_START, formatScore } from '@/lib/scores';

type Next = { kind: 'review'; score: number } | null;

/**
 * Rate a spot from 1.0 to 5.0. The parent owns saving, so it can show the new score right away.
 * "write a review" hands the picked score to the review screen once the sheet is gone.
 */
export function RateSheet({
  open,
  name,
  current,
  hasReview,
  onClose,
  onSave,
  onRemove,
  onReview,
}: {
  open: boolean;
  name: string;
  current: number | null;
  hasReview?: boolean;
  onClose: () => void;
  onSave: (score: number) => void;
  onRemove: () => void;
  onReview: (score: number) => void;
}) {
  const styles = useStyles();
  const [score, setScore] = useState(current ?? SCORE_START);
  const next = useRef<Next>(null);

  useEffect(() => {
    if (open) {
      setScore(current ?? SCORE_START);
      next.current = null;
    }
  }, [open, current]);

  const title = current !== null ? `still a ${formatScore(current)}?` : `rate ${name.toLowerCase()}`;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      onClosed={() => {
        const then = next.current;
        next.current = null;
        if (then?.kind === 'review') onReview(then.score);
      }}
    >
      <Text style={styles.title} numberOfLines={2}>
        {title}
      </Text>
      <Text style={styles.sub}>
        {current !== null ? `${name.toLowerCase()} · slide to change your score` : 'how was it? drag, then fine-tune'}
      </Text>
      <View style={styles.slider}>
        <RatingSlider value={score} onChange={setScore} />
      </View>
      <View style={styles.actions}>
        <Button
          label={current !== null ? 'update score' : 'save score'}
          onPress={() => {
            onSave(score);
            onClose();
          }}
        />
        <Button
          label={hasReview ? 'edit your review' : 'write a review'}
          variant="secondary"
          onPress={() => {
            next.current = { kind: 'review', score };
            onClose();
          }}
        />
        {current !== null ? (
          <Button
            label="remove my rating"
            variant="plain"
            size="sm"
            onPress={() => {
              onRemove();
              onClose();
            }}
          />
        ) : null}
      </View>
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  title: {
    ...type.title,
    color: c.text,
  },
  sub: {
    ...type.meta,
    color: c.textMuted,
    marginTop: 2,
  },
  slider: {
    marginTop: space.lg,
  },
  actions: {
    marginTop: space.xl,
    gap: space.sm,
  },
}));
