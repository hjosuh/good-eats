import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { captureRef } from 'react-native-view-shot';
import { Avatar } from '@/components/ui/Avatar';
import { useAuth } from '@/contexts/AuthContext';
import { fonts, passInks as ink } from '@/constants/theme';
import { drawInviteCardsWith } from '@/lib/inviteCard';

const WIDTH = 320;
const HEIGHT = 400;

/**
 * Draws the picture that goes out with an invite. It sits under the app's screens, in the window but never seen, and
 * only while a picture is being made. iPhone only: Android's share sheet can't take a picture and a link together.
 */
export function InviteCardHost() {
  const { profile } = useAuth();
  const card = useRef<ComponentRef<typeof View>>(null);
  const [username, setUsername] = useState<string | null>(null);
  const photo = profile?.avatar_url ?? null;

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    drawInviteCardsWith(async (from) => {
      setUsername(from);
      try {
        // Long enough to lay out, and for a profile photo that's usually already on the phone.
        await new Promise((resolve) => setTimeout(resolve, photo ? 400 : 120));
        const uri = await captureRef(card, {
          format: 'jpg',
          quality: 0.92,
          width: WIDTH * 3,
          height: HEIGHT * 3,
          result: 'tmpfile',
          // The usual way copies what's on screen, and this is under other screens.
          useRenderInContext: true,
        });
        return uri.startsWith('file://') ? uri : `file://${uri}`;
      } finally {
        setUsername(null);
      }
    });
    return () => drawInviteCardsWith(null);
  }, [photo]);

  if (!username) return null;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.under}>
      <View ref={card} collapsable={false}>
        <InviteCard username={username} name={profile?.display_name || username} photo={photo} />
      </View>
    </View>
  );
}

/** The invite itself. The same in light and dark mode, because it's going to someone else's phone. */
export function InviteCard({ username, name, photo }: { username: string; name: string; photo: string | null }) {
  return (
    <View testID="invite-card" style={styles.card}>
      <Image source={require('@/assets/images/glow-teal.png')} style={[styles.glow, { left: -150, top: -130 }]} />
      <Image source={require('@/assets/images/glow-butter.png')} style={[styles.glow, { left: 110, top: 150, opacity: 0.5 }]} />
      <View style={styles.pass}>
        <LinearGradient colors={ink.glass} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.pane} />
        <View style={styles.row}>
          <Text allowFontScaling={false} style={styles.mark}>
            good eats<Text style={styles.gold}>.</Text>
          </Text>
          <Text allowFontScaling={false} style={styles.eyebrow}>
            private table
          </Text>
        </View>

        <View style={styles.middle}>
          <View style={styles.face}>
            {photo ? (
              <Avatar name={name} path={photo} size={64} />
            ) : (
              <Text allowFontScaling={false} style={styles.initial}>
                {[...name.toLowerCase()][0]}
              </Text>
            )}
          </View>
          <Text allowFontScaling={false} style={styles.title}>
            i saved you{'\n'}a seat
          </Text>
          <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={styles.from}>
            @{username}
          </Text>
        </View>

        <View style={styles.rule} />
        <View style={styles.row}>
          <Text allowFontScaling={false} style={styles.small}>
            see what your friends are eating
          </Text>
          <Text allowFontScaling={false} style={[styles.small, styles.gold]}>
            on the app store
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  under: { position: 'absolute', left: 0, top: 0 },
  card: { width: WIDTH, height: HEIGHT, padding: 18, backgroundColor: ink.bg, overflow: 'hidden' },
  glow: { position: 'absolute', width: 400, height: 400, opacity: 0.6 },
  pass: {
    flex: 1,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: ink.goldEdge,
    paddingHorizontal: 20,
    paddingVertical: 18,
    justifyContent: 'space-between',
  },
  pane: { ...StyleSheet.absoluteFill, borderRadius: 25 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  mark: { fontFamily: fonts.serifMedium, fontSize: 21, lineHeight: 26, letterSpacing: -0.5, color: ink.text },
  gold: { color: ink.gold },
  eyebrow: { fontFamily: fonts.semibold, fontSize: 10, letterSpacing: 1.4, textTransform: 'uppercase', color: ink.gold },
  middle: { alignItems: 'center', gap: 10 },
  face: { width: 73, height: 73, alignItems: 'center', justifyContent: 'center', borderRadius: 37, borderWidth: 1.5, borderColor: ink.gold },
  initial: { fontFamily: fonts.serifMedium, fontSize: 34, lineHeight: 42, color: ink.gold },
  title: { fontFamily: fonts.serifMedium, fontSize: 40, lineHeight: 42, letterSpacing: -1.2, textAlign: 'center', color: ink.text },
  from: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: ink.soft },
  rule: { height: 0, borderTopWidth: 1, borderStyle: 'dashed', borderColor: ink.goldEdge },
  small: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 15, color: ink.soft },
});
