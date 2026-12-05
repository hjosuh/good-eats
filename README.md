# Good Eats

BeReal-style food check-in on Expo + Supabase. Snap today’s meal in a short daily window to unlock friends’ posts.

## Stack

- Expo SDK 58 + Expo Router + TypeScript
- Supabase Auth, Postgres (RLS), Storage
- expo-camera, expo-haptics, expo-notifications

## Run

```bash
cd good-eats
cp .env.example .env   # already filled for project ojkctrhedoyndhduuqch in this workspace
npm install
npx expo start
```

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
