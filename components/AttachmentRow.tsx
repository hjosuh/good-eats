import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, imageFade, radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';

type Props = {
  ios: SFSymbol;
  md: AndroidSymbol;
  /** What the empty row says, e.g. "Add a location". */
  placeholder: string;
  title?: string | null;
  detail?: string | null;
  artworkUrl?: string | null;
  /** Shown instead of the chevron when the row cannot be used on this device. */
  note?: string;
  disabled?: boolean;
  clearLabel: string;
  onPress: () => void;
  onClear: () => void;
};

/** One optional thing to attach to a plate: empty it invites a tap, filled it shows the choice. */
export function AttachmentRow({
  ios,
  md,
  placeholder,
  title,
  detail,
  artworkUrl,
  note,
  disabled,
  clearLabel,
  onPress,
  onClear,
}: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const filled = Boolean(title);

  return (
    <View style={[styles.row, note && styles.unavailable]}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={filled ? `${placeholder}: ${title}` : placeholder}
        accessibilityState={{ disabled: Boolean(disabled || note) }}
        pressedScale={0.985}
        disabled={disabled || Boolean(note)}
        onPress={() => {
          buzz.tick();
          onPress();
        }}
        style={styles.main}
      >
        {artworkUrl ? (
          <Image source={{ uri: artworkUrl }} style={styles.art} contentFit="cover" transition={imageFade(120)} />
        ) : (
          <View style={[styles.badge, filled && styles.badgeFilled]}>
            <Icon ios={ios} md={md} size={16} color={filled ? colors.accent : colors.textMuted} />
          </View>
        )}
        <View style={styles.text}>
          {filled ? (
            <>
              <Text style={styles.title} numberOfLines={1}>
                {title}
              </Text>
              {detail ? (
                <Text style={styles.detail} numberOfLines={1}>
                  {detail}
                </Text>
              ) : null}
            </>
          ) : (
            <Text style={styles.placeholder} numberOfLines={1}>
              {placeholder}
            </Text>
          )}
        </View>
        {!filled && note ? <Text style={styles.note}>{note}</Text> : null}
        {!filled && !note ? <Icon ios="chevron.right" md="chevron_right" size={13} color={colors.textFaint} /> : null}
      </PressableScale>
      {filled ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={clearLabel}
          pressedScale={0.88}
          hitSlop={8}
          disabled={disabled}
          onPress={() => {
            buzz.tick();
            onClear();
          }}
          style={styles.clear}
        >
          <Icon ios="xmark" md="close" size={13} color={colors.textMuted} />
        </PressableScale>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.md,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
  },
  unavailable: {
    opacity: 0.6,
  },
  main: {
    flex: 1,
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingLeft: space.md,
    paddingRight: space.lg,
  },
  badge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: c.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeFilled: {
    backgroundColor: c.accentSoft,
  },
  art: {
    width: 36,
    height: 36,
    borderRadius: radii.sm - 4,
    backgroundColor: c.fill,
  },
  text: {
    flex: 1,
    justifyContent: 'center',
  },
  placeholder: {
    ...type.body,
    fontSize: 16,
    color: c.textMuted,
  },
  title: {
    ...type.name,
    color: c.text,
  },
  detail: {
    ...type.meta,
    color: c.textMuted,
    marginTop: 1,
  },
  note: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.textFaint,
  },
  clear: {
    width: 28,
    height: 28,
    borderRadius: 14,
    marginRight: space.md,
    backgroundColor: c.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
