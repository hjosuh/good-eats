import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';

/** Cross-platform icon: SF Symbol on iOS, Material Symbol on Android and web. */
export function Icon({
  ios,
  md,
  color,
  size = 22,
}: {
  ios: SFSymbol;
  md: AndroidSymbol;
  color: string;
  size?: number;
}) {
  return <SymbolView name={{ ios, android: md, web: md }} tintColor={color} size={size} />;
}
