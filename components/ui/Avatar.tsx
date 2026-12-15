import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useTheme } from '@/contexts/ThemeContext';
import { fonts, imageFade } from '@/constants/theme';
import { avatarUrl } from '@/lib/avatars';

/** `path` is a `profiles.avatar_url` storage path; falls back to the initial when unset or broken. */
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
