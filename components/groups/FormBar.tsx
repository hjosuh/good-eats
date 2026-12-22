import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button } from '@/components/ui/Button';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles } from '@/contexts/ThemeContext';
import { space, type } from '@/constants/theme';

/** Cancel on the left, a title, and the send button on the right. */
export function FormBar({
  title,
  action,
  ready,
  busy,
  onSubmit,
}: {
  title: string;
  action: string;
  ready: boolean;
  busy: boolean;
  onSubmit: () => void;
}) {
  const styles = useStyles();
  return (
    <View style={styles.bar}>
      <PressableScale
        accessibilityRole="button"
        hitSlop={10}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/manage'))}
        style={styles.side}
      >
        <Text style={styles.cancel}>cancel</Text>
      </PressableScale>
      <Text style={styles.title}>{title}</Text>
      <View style={[styles.side, styles.right]}>
        <Button label={action} size="sm" disabled={!ready} loading={busy} onPress={onSubmit} />
      </View>
    </View>
  );
}

export const useFormStyles = makeStyles((c) => ({
  content: {
    paddingTop: space.sm,
    gap: space.xl,
  },
  block: {
    gap: space.sm,
  },
  label: {
    ...type.label,
    color: c.textMuted,
  },
  hint: {
    ...type.meta,
    fontSize: 12,
    color: c.textFaint,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
}));

const useStyles = makeStyles((c) => ({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  side: {
    minWidth: 72,
  },
  right: {
    alignItems: 'flex-end',
  },
  title: {
    ...type.name,
    color: c.text,
  },
  cancel: {
    ...type.body,
    color: c.textMuted,
  },
}));
