import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { gutter, radii, space, type } from '@/constants/theme';
import { confirmDestructive } from '@/lib/confirm';
import { buzz } from '@/lib/haptics';
import {
  discardQueuedPlate,
  onPlateQueue,
  retryQueuedPlate,
  waitingPlates,
  type PlateDraft,
} from '@/lib/plateQueue';

/** Plates that couldn't post yet, shown at the top of the feed until they're up. */
export function WaitingPlates() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const [plates, setPlates] = useState<PlateDraft[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    waitingPlates(user.id).then((list) => alive && setPlates(list));
    const off = onPlateQueue((list) => setPlates(list.filter((d) => d.userId === user.id)));
    return () => {
      alive = false;
      off();
    };
  }, [user]);

  if (!plates.length) return null;

  return (
    <View style={styles.wrap}>
      {plates.map((plate, index) => (
        <View key={plate.id} style={[styles.card, index > 0 && styles.cardDivider]}>
          <Image source={{ uri: plate.food }} style={styles.thumb} contentFit="cover" />
          <View style={styles.text}>
            <Text style={styles.title}>{plate.error ? 'couldn’t post this plate' : 'waiting to post'}</Text>
            <Text style={styles.meta} numberOfLines={2}>
              {plate.error ?? 'no connection right now. it posts itself as soon as you’re back online.'}
            </Text>
            <View style={styles.actions}>
              {busy === plate.id ? (
                <ActivityIndicator color={colors.textMuted} />
              ) : (
                <>
                  <Button
                    label="try now"
                    size="sm"
                    variant="plain"
                    onPress={async () => {
                      buzz.tick();
                      setBusy(plate.id);
                      await retryQueuedPlate(plate.id).catch(() => undefined);
                      setBusy(null);
                    }}
                  />
                  <Button
                    label="discard"
                    size="sm"
                    variant="plain"
                    onPress={() =>
                      confirmDestructive('discard this plate?', 'its photos are deleted from your phone.', 'discard', () => {
                        buzz.tick();
                        discardQueuedPlate(plate.id);
                      })
                    }
                  />
                </>
              )}
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: {
    paddingHorizontal: gutter,
    marginBottom: space.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
  },
  card: {
    flexDirection: 'row',
    gap: space.md,
    paddingVertical: space.md,
  },
  cardDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  thumb: {
    width: 56,
    height: 70,
    borderRadius: radii.photo,
    backgroundColor: c.fill,
  },
  text: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...type.place,
    fontSize: 18,
    lineHeight: 23,
    color: c.text,
  },
  meta: {
    ...type.meta,
    color: c.textMuted,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.sm,
  },
}));
