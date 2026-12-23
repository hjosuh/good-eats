import { Text, View } from 'react-native';
import { Image } from 'expo-image';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { imageFade, radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';

type Props = {
  ios: SFSymbol;
  md: AndroidSymbol;
  /** What the empty row says, e.g. "Add a location". */
  placeholder: string;
  title?: string | null;
  detail?: string | null;
  artworkUrl?: string | null;
  disabled?: boolean;
  /** `raised` for rows on a sheet, which already sits on the card color. */
  tone?: 'canvas' | 'raised';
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
  disabled,
  tone = 'canvas',
  clearLabel,
  onPress,
  onClear,
}: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const filled = Boolean(title);
  const raised = tone === 'raised';

  return (
    <View style={[styles.row, raised && styles.rowRaised, disabled && styles.unavailable]}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={filled ? `${placeholder}: ${title}` : placeholder}
        accessibilityState={{ disabled: Boolean(disabled) }}
        pressedScale={0.985}
        disabled={disabled}
        onPress={() => {
          buzz.tick();
          onPress();
        }}
        style={styles.main}
      >
        {artworkUrl ? (
          <Image
            source={{ uri: artworkUrl }}
            style={[styles.art, raised && styles.inset]}
            contentFit="cover"
            transition={imageFade(120)}
          />
        ) : (
          <View style={[styles.badge, raised && styles.inset, filled && styles.badgeFilled]}>
            <Icon ios={ios} md={md} size={15} color={filled ? colors.accent : colors.textMuted} />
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
        {!filled ? <Icon ios="chevron.right" md="chevron_right" size={12} color={colors.textFaint} /> : null}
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
          style={[styles.clear, raised && styles.inset]}
        >
          <Icon ios="xmark" md="close" size={13} color={colors.textMuted} />
        </PressableScale>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.md,
    backgroundColor: c.card,
  },
  rowRaised: {
    backgroundColor: c.fill,
  },
  inset: {
    backgroundColor: c.surface,
  },
  unavailable: {
    opacity: 0.6,
  },
  main: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingLeft: space.md,
    paddingRight: space.lg,
  },
  badge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: c.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeFilled: {
    backgroundColor: c.accentSoft,
  },
  art: {
    width: 30,
    height: 30,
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
