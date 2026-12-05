# Good Eats

BeReal-style food check-in on Expo + Supabase. Snap today’s meal in a short daily window to unlock friends’ posts.

## Stack

- Expo SDK 58 + Expo Router + TypeScript
- Supabase Auth, Postgres (RLS), Storage
- expo-camera, expo-haptics, expo-notifications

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

## Supabase

- Project: `ojkctrhedoyndhduuqch`
- Schema + storage bucket `food-posts` already applied remotely
- SQL mirror: `supabase/migrations/20261205000000_good_eats_core_schema.sql`

If you need to re-apply on a fresh project, run that SQL in the Dashboard SQL editor or via Supabase MCP `apply_migration`.

## Screens

- Auth / onboarding (email + password, username claim)
- Today — countdown / open window / posted state
- Capture — food → optional selfie → caption
- Friends — post-gated feed
- Circle — search, requests, accept
- Profile — display name, recent meals, sign out
