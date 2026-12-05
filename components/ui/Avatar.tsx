import { Text, View } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { fonts } from '@/constants/theme';

const TINTS = ['#0F7B6C', '#D9822B', '#7A5AF8', '#E0475B', '#2F80ED', '#4CA36B'];

function tintFor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length];
}

export function Avatar({ name, seed, size = 40 }: { name: string; seed?: string; size?: number }) {
  const { scheme } = useTheme();
  const tint = tintFor(seed ?? name);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: tint + (scheme === 'dark' ? '33' : '1F'),
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ fontFamily: fonts.heavy, fontSize: size * 0.42, color: tint }}>
        {(name.trim()[0] ?? '?').toLowerCase()}
      </Text>
    </View>
  );
}
