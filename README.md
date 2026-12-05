# Good Eats

Food check-ins with your circle on Expo + Supabase. Post whenever you eat; your friends get a push, and posting once today unlocks their posts. Think BeReal's food + selfie pair with Beli's clean, photo-first look. No streaks.

## Stack

- Expo SDK 58 + Expo Router + TypeScript (React Native 0.88, React 19)
- Supabase Auth (phone, Apple, Google), Postgres with RLS, Storage
- expo-camera, expo-image, expo-haptics, expo-notifications (Expo push sent from Postgres via pg_net)
- Reanimated 4 for motion
- iOS: native tab bar (Liquid Glass on iOS 26). Android/web: floating pill tab bar
- Light + dark theme (System / Light / Dark in Settings)
- Layouts fit phones from 320pt wide up to Pro Max; tablets get a centered phone-width column

## Run

```bash
cd good-eats
cp .env.example .env   # copies the project URL + anon key
npm install
npx expo start -c
```

If phone sign-in says **Invalid API key**, your `.env` still has a placeholder.
Open `.env` and confirm `EXPO_PUBLIC_SUPABASE_ANON_KEY` starts with `eyJ…` (not `your-anon-key`),
then restart Metro with `-c`.

Phone test numbers (no real SMS): Supabase Dashboard → Authentication → Providers → Phone →
**Test Phone Numbers and OTPs**, e.g. `15551234567=123456`, then use `+1 555 123 4567` / `123456` in the app.
Twilio credentials must still be present (placeholders are fine for test numbers only).

Use Expo Go on a device for camera + haptics. Web works for auth/UI smoke tests (camera limited).

### Checks

```bash
npx tsc --noEmit
npx expo-doctor
npx expo export --platform ios --platform android --output-dir /tmp/ge-native
```

## Push notifications

Pushes ("maya just ate 🍽️", nudges) need an EAS project id:

```bash
npx eas init        # writes extra.eas.projectId into app.json
```

Then sign in on a physical iPhone (Expo Go works on iOS). Android push needs a development build
(`npx eas build --profile development --platform android`); Expo Go on Android no longer supports push.
Without a project id the app runs normally and simply skips push registration.

## Supabase

- Project: `ojkctrhedoyndhduuqch`
- Schema + private storage bucket `food-posts` already applied remotely
- SQL mirror: `supabase/migrations/` (apply in filename order)
- Feed gating lives in the database: friends' posts are only readable once `has_posted_today` is true for you

If you need to re-apply on a fresh project, run those files in the Dashboard SQL editor or via Supabase MCP `apply_migration`.

## Screens

- Auth / onboarding (Apple, Google or phone code, then username claim)
- Feed — your plates from today, then friends’ 4:5 meal photos with a tap-to-swap selfie; locked until you post today
- Photo viewer — tap any meal photo (feed, your plates, profile grid, capture review) to expand it full screen
- Capture — food → optional selfie → caption (camera or photo library); post as many times a day as you like
- Circle — search, requests, accept, nudge friends (5 preset nudges, 1 per minute per friend)
- You — profile card and meal grid; gear button opens Settings
- Settings — username, display name, appearance, notifications (native), sign out

## Project layout

```
app/
  (auth)/            login, phone code, onboarding
  (tabs)/            index (Feed), manage (Circle), profile (You)
  capture.tsx        camera → selfie → review, full-screen modal
  settings.tsx       pushed from the You tab
components/
  navigation/        AppTabs.ios.tsx (native tabs), AppTabs.tsx (pill tab bar)
  ui/                Screen, Button, TextField, Segmented, Sheet, Avatar, PressableScale, Icon
  MealPhoto, PostItem, PhotoViewer, NudgeSheet, PushBridge
contexts/            AuthContext, ThemeContext (useTheme, makeStyles)
constants/theme.ts   palettes, spacing, radii, type, motion, layout caps
lib/                 supabase client, uploads, signed photo URLs, meals, push, haptics
supabase/migrations/ schema, RLS, push triggers, nudges
```

## Design rules

- **Theme:** build styles with `makeStyles((c) => …)` and the tokens in `constants/theme.ts` (`space`, `gutter` = 20, `radii`, `type`, `motion`). Never hard-code colors; every palette key exists in light and dark.
- **Screens:** wrap pages in `Screen` (`scroll`, `tabbed`, `flush`). It pads with `useSafeAreaInsets()` (the native `SafeAreaView` reports no top inset inside the full-screen capture modal), leaves room for the tab bar, and centers content in a column capped at `maxContentWidth` (560).
- **Widths:** size anything from `useContentWidth()`, not the raw window width, so tablets keep phone proportions. Give a `flex: 1` TextInput `minWidth: 0` or it overflows narrow phones.
- **Photos:** private bucket, so images load through signed URLs cached in `lib/photos.ts` (cleared on sign out). Use `imageFade()` for expo-image transitions (native only).
- **Haptics:** `buzz` in `lib/haptics.ts` — `tick` for a changed choice, `tap` for a physical action (shutter, swap, flip), `success` / `error` for results the user is waiting on. Never on mount, scroll or refresh.
