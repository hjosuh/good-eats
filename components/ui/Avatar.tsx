import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useTheme } from '@/contexts/ThemeContext';
import { fonts, imageFade } from '@/constants/theme';
import { popPath } from '@/lib/avatarPaths';
import { avatarUrl } from '@/lib/avatars';
import { POP_RATIO } from '@/lib/cutoutPage';

/** Below this a pop-out is too small to notice, so the plain square is shown and less is downloaded. */
const POP_MIN = 40;

/**
 * `path` is a `profiles.avatar_url` storage path; falls back to the initial when unset or broken. A pop-out keeps the
 * same footprint, with the head drawn over whatever is just above it.
 */
export function Avatar({
  name,
  path,
  size = 40,
}: {
  name: string;
  path?: string | null;
  size?: number;
}) {
  const { colors } = useTheme();
  const uri = avatarUrl(path);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);
  const pop = size >= POP_MIN ? avatarUrl(popPath(path)) : null;
  const [popFailed, setPopFailed] = useState(false);
  useEffect(() => setPopFailed(false), [pop]);

  if (pop && !popFailed) {
    return (
      <View style={{ width: size, height: size }}>
        <Image
          source={{ uri: pop }}
          style={{ position: 'absolute', left: 0, bottom: 0, width: size, height: size * POP_RATIO }}
          contentFit="contain"
          transition={imageFade(120)}
          cachePolicy="memory-disk"
          recyclingKey={pop}
          accessibilityIgnoresInvertColors
          onError={() => setPopFailed(true)}
        />
      </View>
    );
  }

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.fill,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.hairline,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {uri && !failed ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={imageFade(120)}
          cachePolicy="memory-disk"
          recyclingKey={uri}
          accessibilityIgnoresInvertColors
          onError={() => setFailed(true)}
        />
      ) : (
        <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: fonts.bold, fontSize: size * 0.4, color: colors.text }}>
          {(name.trim()[0] ?? '?').toLowerCase()}
        </Text>
      )}
    </View>
  );
}
