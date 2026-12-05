# Good Eats

Food check-ins with your circle on Expo + Supabase. Post whenever you eat; your friends get a push, and posting once today unlocks their posts.

## Stack

- Expo SDK 58 + Expo Router + TypeScript
- Supabase Auth, Postgres (RLS), Storage
- expo-camera, expo-haptics, expo-notifications (Expo push sent from Postgres via pg_net)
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
- Schema + storage bucket `food-posts` already applied remotely
- SQL mirror: `supabase/migrations/` (apply in filename order)

If you need to re-apply on a fresh project, run those files in the Dashboard SQL editor or via Supabase MCP `apply_migration`.

## Screens

- Auth / onboarding (Apple, Google or phone code, then username claim)
- Feed — your plates from today, then friends’ 4:5 meal photos with a tap-to-swap selfie; locked until you post today
- Photo viewer — tap any meal photo (feed, your plates, profile grid, capture review) to expand it full screen
- Capture — food → optional selfie → caption (camera or photo library); post as many times a day as you like
- Circle — search, requests, accept, nudge friends (5 preset nudges, 1 per minute per friend)
- You — profile card and meal grid; gear button opens Settings
- Settings — username, display name, appearance, notifications (native), sign out
