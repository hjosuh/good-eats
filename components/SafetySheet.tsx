import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Sheet } from '@/components/ui/Sheet';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { space, type } from '@/constants/theme';
import { confirmDestructive } from '@/lib/confirm';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import {
  REPORT_REASONS,
  TARGET_NOUN,
  blockFoodie,
  reportContent,
  type ReportReason,
  type SafetyTarget,
} from '@/lib/safety';

export type SafetyOutcome = 'reported' | 'blocked';

type Step = 'menu' | 'reasons' | 'reported';

/**
 * Report / block sheet for someone else's content. Render `sheet` inside the same tree as the
 * content (so it stacks over modals like the plate viewer) and call `open(target)`.
 * `onDone` fires after a report or block so the caller can drop the hidden content.
 */
export function useSafetySheet(onDone?: (outcome: SafetyOutcome, target: SafetyTarget) => void) {
  const [target, setTarget] = useState<SafetyTarget | null>(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const open = useCallback((next: SafetyTarget) => {
    buzz.tick();
    setTarget(next);
  }, []);
  const sheet = (
    <SafetySheet
      target={target}
      onClose={() => setTarget(null)}
      onDone={(outcome, t) => doneRef.current?.(outcome, t)}
    />
  );
  return { open, sheet };
}

function SafetySheet({
  target,
  onClose,
  onDone,
}: {
  target: SafetyTarget | null;
  onClose: () => void;
  onDone: (outcome: SafetyOutcome, target: SafetyTarget) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const [shown, setShown] = useState<SafetyTarget | null>(target);
  const [step, setStep] = useState<Step>('menu');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reported, setReported] = useState(false);

  if (target && target !== shown) {
    setShown(target);
    setStep('menu');
    setBusy(null);
    setError(null);
    setReported(false);
  }

  const name = (shown?.name || 'this foodie').toLowerCase();
  const noun = shown ? TARGET_NOUN[shown.type] : 'post';

  async function report(reason: ReportReason) {
    if (!shown || busy) return;
    setBusy(reason);
    setError(null);
    try {
      await reportContent(shown, reason);
      buzz.success();
      setReported(true);
      setStep('reported');
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not send that report.'));
    } finally {
      setBusy(null);
    }
  }

  function block() {
    if (!shown || !user || busy) return;
    const t = shown;
    confirmDestructive(
      `block ${name}?`,
      "you'll stop being foodies, and neither of you will see the other's plates, comments, reactions or reviews. they won't be told.",
      'block',
      async () => {
        setBusy('block');
        setError(null);
        try {
          await blockFoodie(user.id, t.userId);
          buzz.success();
          onDone('blocked', t);
          onClose();
        } catch (err) {
          buzz.error();
          setError(errorText(err, 'could not block them.'));
        } finally {
          setBusy(null);
        }
      }
    );
  }

  function close() {
    if (reported && shown) onDone('reported', shown);
    onClose();
  }

  function row(label: string, onPress: () => void, opts: { key: string; danger?: boolean; first?: boolean; icon?: [SFSymbol, AndroidSymbol] }) {
    return (
      <PressableScale
        key={opts.key}
        accessibilityRole="button"
        accessibilityLabel={label}
        pressedScale={0.985}
        disabled={!!busy}
        onPress={onPress}
        style={[styles.row, !opts.first && styles.divider]}
      >
        {opts.icon ? (
          <Icon ios={opts.icon[0]} md={opts.icon[1]} size={18} color={opts.danger ? colors.danger : colors.textMuted} />
        ) : null}
        <Text style={[styles.label, opts.danger && styles.danger]}>{label}</Text>
        {busy === opts.key ? <ActivityIndicator color={colors.textMuted} /> : null}
      </PressableScale>
    );
  }

  return (
    <Sheet open={!!target} onClose={close}>
      {step === 'menu' ? (
        <>
          <Text style={styles.title}>{shown?.type === 'profile' ? name : `${name}'s ${noun}`}</Text>
          <View style={styles.list}>
            {row(`report ${noun}`, () => setStep('reasons'), {
              key: 'report',
              first: true,
              icon: ['flag', 'flag'],
            })}
            {row(`block ${name}`, block, { key: 'block', danger: true, icon: ['hand.raised', 'block'] })}
          </View>
        </>
      ) : step === 'reasons' ? (
        <>
          <Text style={styles.title}>why are you reporting this {noun}?</Text>
          <Text style={styles.sub}>reports are private. {name} won't know it was you.</Text>
          <View style={styles.list}>
            {REPORT_REASONS.map((r, i) => row(r.label, () => report(r.value), { key: r.value, first: i === 0 }))}
          </View>
        </>
      ) : (
        <>
          <View style={styles.doneHead}>
            <Icon ios="checkmark.circle.fill" md="check_circle" size={22} color={colors.accent} />
            <Text style={styles.title}>thanks for telling us</Text>
          </View>
          <Text style={styles.sub}>
            we've hidden it for you and will review it within 24 hours. if it breaks our rules, we'll remove it and may
            remove {name}'s account.
          </Text>
          <View style={styles.list}>
            {row(`also block ${name}`, block, { key: 'block', first: true, danger: true, icon: ['hand.raised', 'block'] })}
            {row('done', close, { key: 'done' })}
          </View>
        </>
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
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
    marginTop: space.xs,
  },
  doneHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  list: {
    marginTop: space.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    height: 52,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  label: {
    ...type.body,
    fontSize: 16,
    color: c.text,
    flex: 1,
  },
  danger: {
    color: c.danger,
  },
  error: {
    ...type.meta,
    color: c.danger,
    textAlign: 'center',
    marginTop: space.md,
  },
}));
