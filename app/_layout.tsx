import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { isRunningInExpoGo } from 'expo';
import {
  DarkTheme,
  DefaultTheme,
  ErrorBoundary as RouterErrorBoundary,
  Stack,
  ThemeProvider as NavThemeProvider,
  useRouter,
  useSegments,
  type ErrorBoundaryProps,
  type Href,
} from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import {
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_600SemiBold,
  DMSans_700Bold,
  DMSans_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/dm-sans';
// Per-weight subpaths so only these four Newsreader files ship, not the whole family.
import { Newsreader_400Regular } from '@expo-google-fonts/newsreader/400Regular';
import { Newsreader_400Regular_Italic } from '@expo-google-fonts/newsreader/400Regular_Italic';
import { Newsreader_500Medium } from '@expo-google-fonts/newsreader/500Medium';
import { Newsreader_600SemiBold } from '@expo-google-fonts/newsreader/600SemiBold';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import 'react-native-reanimated';

import { TooYoung, useAgeCheck } from '@/components/AgeGate';
import { BrandSplash, SPLASH_FADE_MS } from '@/components/BrandSplash';
import { PushBridge } from '@/components/PushBridge';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { SongPreviewProvider } from '@/contexts/SongPreviewContext';
import { useUpdateOnReturn } from '@/lib/appUpdates';
import { InviteCardHost } from '@/components/InviteCardHost';
import { homeRoute } from '@/lib/invite';
import { startInviteStore } from '@/lib/inviteStore';
import { reportError, setReportingUser, withCrashReporting } from '@/lib/monitoring';
import { startPlateQueue } from '@/lib/plateQueue';
import { backfillThumbs } from '@/lib/backfillThumbs';
import { ThemeProvider, useTheme } from '@/contexts/ThemeContext';

/** Expo Router's error screen, plus a crash report for whatever broke the screen. */
export function ErrorBoundary(props: ErrorBoundaryProps) {
  useEffect(() => {
    reportError(props.error, { boundary: 'route' });
  }, [props.error]);
  return <RouterErrorBoundary {...props} />;
}

// The launch screen stays up until the first screen is ready, so nobody sees a spinner or a wrong screen first.
SplashScreen.preventAutoHideAsync();
// An invite link opened on an earlier run is still waiting.
startInviteStore();
// Expo Go shows its own launch screen and warns about this.
if (!isRunningInExpoGo()) SplashScreen.setOptions({ duration: 300, fade: true });

/** Past this, the app draws the launch screen itself with a spinner, so a slow network never looks frozen. */
const SPLASH_MAX_MS = 4000;
/** Time for the first screen to draw, or for a redirect's transition to finish, before the splash fades. */
const SETTLE_MS = 60;
const REDIRECT_SETTLE_MS = 350;

function needsOnboarding(username?: string | null) {
  if (!username) return true;
  return username.startsWith('eater_');
}

/** Where someone should be instead of `segments`, or null when they're already in the right place. */
function redirectFor(signedIn: boolean, username: string | null | undefined, segments: string[]): Href | null {
  if (segments[0] === 'auth-callback') return null;
  const inAuth = segments[0] === '(auth)';
  if (!signedIn) return inAuth ? null : '/(auth)/login';
  if (needsOnboarding(username)) return segments.includes('onboarding') ? null : '/(auth)/onboarding';
  return inAuth ? homeRoute() : null;
}

function AuthGate({ children }: { children: React.ReactNode }) {
  const { session, profile, loading } = useAuth();
  const userId = session?.user.id ?? null;
  useEffect(() => setReportingUser(userId), [userId]);
  const { colors } = useTheme();
  const segments = useSegments();
  const router = useRouter();
  const [booted, setBooted] = useState(false);
  const [slow, setSlow] = useState(false);
  const [splashGone, setSplashGone] = useState(false);
  const redirected = useRef(false);
  const age = useAgeCheck(booted);
  const tooYoung = age === 'too_young';
  useUpdateOnReturn(booted && segments[0] === '(tabs)');
  // Plates that couldn't post for want of a connection go up once there is one.
  useEffect(() => {
    startPlateQueue(age === 'open' ? userId : null);
    if (!userId || age !== 'open') return;
    // Later, so it never competes with opening the feed.
    const timer = setTimeout(() => backfillThumbs(userId), 20_000);
    return () => clearTimeout(timer);
  }, [userId, age]);
  const target = loading ? null : redirectFor(Boolean(session), profile?.username, segments as string[]);

  useEffect(() => {
    // Under 13 the screens are gone, so there's nothing to redirect.
    if (!target || tooYoung) return;
    if (!booted) redirected.current = true;
    router.replace(target);
  }, [target, booted, router, tooYoung]);

  useEffect(() => {
    if (booted) return;
    if (loading) {
      const timer = setTimeout(() => setSlow(true), SPLASH_MAX_MS);
      return () => clearTimeout(timer);
    }
    if (target) return;
    const timer = setTimeout(() => setBooted(true), redirected.current ? REDIRECT_SETTLE_MS : SETTLE_MS);
    return () => clearTimeout(timer);
  }, [booted, loading, target]);

  useEffect(() => {
    if (booted || slow) SplashScreen.hideAsync().catch(() => {});
  }, [booted, slow]);

  useEffect(() => {
    if (!booted) return;
    const timer = setTimeout(() => setSplashGone(true), SPLASH_FADE_MS);
    return () => clearTimeout(timer);
  }, [booted]);

  let content: React.ReactNode = null;
  if (tooYoung) {
    content = <TooYoung />;
  } else if (!loading) {
    content = (
      <>
        {age === 'open' && session && !needsOnboarding(profile?.username) ? <PushBridge /> : null}
        {children}
      </>
    );
  } else if (booted) {
    content = (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return (
    <>
      {content}
      {/* Sits under the native launch screen until it fades, then fades itself (and is the splash on web). */}
      {splashGone ? null : <BrandSplash busy={slow && loading} hidden={booted} />}
    </>
  );
}

function ThemedApp() {
  const { colors, scheme } = useTheme();

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.bg).catch(() => {});
  }, [colors.bg]);

  const navTheme = useMemo(() => {
    const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.accent,
        background: colors.bg,
        card: colors.surface,
        text: colors.text,
        border: colors.hairline,
      },
    };
  }, [scheme, colors]);

  return (
    <NavThemeProvider value={navTheme}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <AuthGate>
        <InviteCardHost />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.bg },
            animation: 'fade',
          }}
        >
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="settings" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="place/[id]" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="reviews/[placeId]" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="explore" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="lists" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="list/[id]" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="foodie/[id]" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="activity" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="find-friends" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="profile-photo" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="food-map" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="foodies" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="wrapped" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="wrapped/[year]" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
          <Stack.Screen name="tutorial" options={{ animation: 'fade', gestureEnabled: false }} />
          <Stack.Screen name="poll/[id]" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="plan/[id]" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="admin" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="poll/new" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="plan/new" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
          <Stack.Screen
            name="review/[placeId]"
            options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
          />
          <Stack.Screen
            name="capture"
            options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
          />
        </Stack>
      </AuthGate>
    </NavThemeProvider>
  );
}

function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
    DMSans_800ExtraBold,
    Newsreader_400Regular,
    Newsreader_400Regular_Italic,
    Newsreader_500Medium,
    Newsreader_600SemiBold,
  });

  // If the fonts fail, carry on with the system font rather than hold the launch screen forever.
  if (!fontsLoaded && !fontError) return <BrandSplash />;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider>
        <AuthProvider>
          <SongPreviewProvider>
            <ThemedApp />
          </SongPreviewProvider>
        </AuthProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

export default withCrashReporting(RootLayout);
