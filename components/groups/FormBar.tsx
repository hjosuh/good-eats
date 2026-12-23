import { StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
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

/** The form's headline, typed straight onto the page. */
export function FormTitle(props: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  maxLength: number;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <TextInput
      {...props}
      accessibilityLabel={props.placeholder}
      placeholderTextColor={colors.textFaint}
      selectionColor={colors.accent}
      cursorColor={colors.accent}
      autoCapitalize="none"
      returnKeyType="done"
      style={styles.headline}
    />
  );
}

/** A spot already in the poll, with a button to take it out. */
export function PickedSpotRow({
  spot,
  first,
  onRemove,
}: {
  spot: { name: string; address: string | null };
  first?: boolean;
  onRemove: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={[styles.spot, !first && styles.divider]}>
      <Icon ios="mappin.and.ellipse" md="place" size={17} color={colors.accent} />
      <View style={styles.spotText}>
        <Text style={styles.title} numberOfLines={1}>
          {spot.name.toLowerCase()}
        </Text>
        {spot.address ? (
          <Text style={styles.address} numberOfLines={1}>
            {spot.address.toLowerCase()}
          </Text>
        ) : null}
      </View>
      <PressableScale accessibilityRole="button" accessibilityLabel={`remove ${spot.name}`} hitSlop={12} onPress={onRemove}>
        <Icon ios="xmark" md="close" size={13} color={colors.textMuted} />
      </PressableScale>
    </View>
  );
}

export const useFormStyles = makeStyles((c) => ({
  content: {
    paddingTop: space.sm,
    gap: space.lg,
  },
  block: {
    gap: space.sm,
  },
  label: {
    ...type.label,
    color: c.textMuted,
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
  headline: {
    ...type.title,
    // A fixed line height clips typed text on iOS single-line inputs.
    lineHeight: undefined,
    color: c.text,
    paddingVertical: space.sm,
  },
  spot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 52,
    paddingVertical: space.sm,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  spotText: {
    flex: 1,
    gap: 1,
  },
  address: {
    ...type.meta,
    color: c.textMuted,
  },
}));
