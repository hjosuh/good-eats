import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Sheet } from '@/components/ui/Sheet';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { motion, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { supabase } from '@/lib/supabase';
import { NUDGES, type NudgeKind, type Profile } from '@/lib/types';

export function NudgeSheet({ friend, onClose }: { friend: Profile | null; onClose: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [shown, setShown] = useState<Profile | null>(friend);
  const [sending, setSending] = useState<NudgeKind | null>(null);
  const [sent, setSent] = useState<NudgeKind | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (friend) {
      setShown(friend);
      setSending(null);
      setSent(null);
      setError(null);
    }
  }, [friend]);

  const name = (shown?.display_name || shown?.username || '').toLowerCase();

  async function send(kind: NudgeKind) {
    if (!shown || sending || sent) return;
    buzz.tick();
    setError(null);
    setSending(kind);
    const { error: rpcError } = await supabase.rpc('send_nudge', { p_recipient: shown.id, p_kind: kind });
    setSending(null);
    if (rpcError) {
      buzz.error();
      setError(rpcError.message);
      return;
    }
    buzz.success();
    setSent(kind);
    setTimeout(onClose, 700);
  }

  return (
    <Sheet open={!!friend} onClose={onClose}>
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
            {sending === n.kind ? <ActivityIndicator color={colors.textMuted} /> : null}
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
