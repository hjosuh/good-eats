import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Sheet } from '@/components/ui/Sheet';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { motion, space, type } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import { supabase } from '@/lib/supabase';
import { NUDGES, type NudgeKind, type Profile } from '@/lib/types';

export function NudgeSheet({ foodie, onClose }: { foodie: Profile | null; onClose: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [shown, setShown] = useState<Profile | null>(foodie);
  const [sent, setSent] = useState<NudgeKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const session = useRef(0);
  const lastSend = useRef(0);
  const sentTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (foodie) {
      setShown(foodie);
      setSent(null);
      setError(null);
      session.current += 1;
    }
  }, [foodie]);

  useEffect(() => () => clearTimeout(sentTimer.current), []);

  const name = (shown?.display_name || shown?.username || '').toLowerCase();

  // The sheet stays open and every tap sends, so nudges can be spammed; the server caps it at 10 a minute.
  // Each tap is confirmed right away and only walked back if the server refuses it.
  async function send(kind: NudgeKind) {
    if (!shown) return;
    const sheet = session.current;
    const attempt = ++lastSend.current;
    buzz.knock();
    setError(null);
    setSent(kind);
    clearTimeout(sentTimer.current);
    sentTimer.current = setTimeout(() => setSent(null), 900);
    const { error: rpcError } = await supabase.rpc('send_nudge', { p_recipient: shown.id, p_kind: kind });
    if (!rpcError || sheet !== session.current) return;
    if (attempt === lastSend.current) {
      clearTimeout(sentTimer.current);
      setSent(null);
    }
    buzz.error();
    setError(errorText(rpcError, 'could not send that nudge.'));
  }

  return (
    <Sheet open={!!foodie} onClose={onClose}>
      <Text style={styles.title}>nudge {name}</Text>
      <Text style={styles.handle}>@{shown?.username}</Text>
      <View style={styles.list}>
        {NUDGES.map((n, i) => (
          <PressableScale
            key={n.kind}
            accessibilityRole="button"
            accessibilityLabel={n.label}
            pressedScale={0.985}
            onPress={() => send(n.kind)}
            style={[styles.row, i > 0 && styles.divider]}
          >
            <Text style={styles.emoji}>{n.emoji}</Text>
            <Text style={styles.label}>{n.label}</Text>
            {sent === n.kind ? (
              <Animated.View entering={FadeIn.duration(motion.exit)}>
                <Icon ios="checkmark" md="check" color={colors.accent} size={18} />
              </Animated.View>
            ) : null}
          </PressableScale>
        ))}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  title: {
    ...type.title,
    color: c.text,
  },
  handle: {
    ...type.meta,
    color: c.textMuted,
    marginTop: 2,
  },
  list: {
    marginTop: space.lg,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    height: 56,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  emoji: {
    fontSize: 20,
    width: 28,
    textAlign: 'center',
  },
  label: {
    ...type.body,
    fontSize: 16,
    color: c.text,
    flex: 1,
  },
  error: {
    ...type.meta,
    color: c.danger,
    textAlign: 'center',
    marginTop: space.md,
  },
}));
