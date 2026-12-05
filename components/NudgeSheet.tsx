import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, Text, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/ui/Avatar';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii, spacing, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { supabase } from '@/lib/supabase';
import { NUDGES, type NudgeKind, type Profile } from '@/lib/types';

export function NudgeSheet({ friend, onClose }: { friend: Profile | null; onClose: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [sending, setSending] = useState<NudgeKind | null>(null);
  const [sent, setSent] = useState<NudgeKind | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSending(null);
    setSent(null);
    setError(null);
  }, [friend?.id]);

  const name = (friend?.display_name || friend?.username || '').toLowerCase();

  async function send(kind: NudgeKind) {
    if (!friend || sending) return;
    setError(null);
    setSending(kind);
    const { error: rpcError } = await supabase.rpc('send_nudge', { p_recipient: friend.id, p_kind: kind });
    setSending(null);
    if (rpcError) {
      buzz.error();
      setError(rpcError.message);
      return;
    }
    buzz.success();
    setSent(kind);
    setTimeout(onClose, 1100);
  }

  return (
    <Modal visible={!!friend} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close nudges" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]}>
        <View style={styles.grabber} />
        {sent ? (
          <Animated.View entering={ZoomIn.springify()} style={styles.sentWrap}>
            <Text style={styles.sentEmoji}>👉</Text>
            <Text style={styles.title}>nudged {name}</Text>
            <Text style={styles.sub}>{NUDGES.find((n) => n.kind === sent)?.label}</Text>
          </Animated.View>
        ) : (
          <Animated.View entering={FadeIn}>
            <View style={styles.header}>
              <Avatar name={name || '?'} seed={friend?.id} size={52} />
              <View style={styles.headerText}>
                <Text style={styles.title}>nudge {name}</Text>
                <Text style={styles.sub}>they’ll get a push from you</Text>
              </View>
            </View>
            <View style={styles.grid}>
              {NUDGES.map((n) => (
                <Pressable
                  key={n.kind}
                  accessibilityRole="button"
                  accessibilityLabel={n.label}
                  onPress={() => send(n.kind)}
                  disabled={!!sending}
                  style={({ pressed }) => [styles.option, pressed && styles.optionPressed]}
                >
                  <View style={styles.optionEmojiWrap}>
                    {sending === n.kind ? (
                      <ActivityIndicator color={colors.accent} />
                    ) : (
                      <Text style={styles.optionEmoji}>{n.emoji}</Text>
                    )}
                  </View>
                  <Text style={styles.optionLabel}>{n.label}</Text>
                </Pressable>
              ))}
            </View>
            {error ? <Text style={styles.error}>{error}</Text> : null}
          </Animated.View>
        )}
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  backdrop: {
    flex: 1,
    backgroundColor: c.overlay,
  },
  sheet: {
    backgroundColor: c.bg,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingHorizontal: spacing.lg - 4,
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: c.border,
    marginBottom: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: spacing.md,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...type.title,
    fontSize: 24,
    color: c.text,
  },
  sub: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: c.textMuted,
  },
  grid: {
    gap: 8,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 12,
    borderRadius: radii.lg,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
  },
  optionPressed: {
    backgroundColor: c.accentSoft,
    borderColor: c.accent,
    transform: [{ scale: 0.99 }],
  },
  optionEmojiWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionEmoji: {
    fontSize: 22,
  },
  optionLabel: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 16,
    color: c.text,
    letterSpacing: -0.2,
  },
  error: {
    fontFamily: fonts.medium,
    color: c.danger,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  sentWrap: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: spacing.xl,
  },
  sentEmoji: {
    fontSize: 56,
  },
}));
