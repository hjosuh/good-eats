# Good Eats

Food check-ins with your circle on Expo + Supabase. Post whenever you eat; your foodies get a push, and posting once today unlocks their posts. Think BeReal's food + selfie pair with Beli's clean, photo-first look. No streaks.

## Stack

- Expo SDK 58 + Expo Router + TypeScript (React Native 0.88, React 19)
- Supabase Auth (phone, Apple, Google), Postgres with RLS, Storage
- expo-camera, expo-image, expo-haptics, expo-notifications (Expo push sent from Postgres via pg_net)
- Reanimated 4 for motion
- iOS: native tab bar (Liquid Glass on iOS 26). Android/web: floating pill tab bar. Both use five tabs: Feed, Circle, Eats (opens the camera), Recs, You
- Light + dark theme (System / Light / Dark in Settings): cool near-black + teal dark, white + deep teal light, Newsreader serif for titles, spot names and scores, DM Sans for everything else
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
Real codes are texted by Bird through the Send SMS auth hook (`supabase/functions/send-sms`), which needs the
function secrets `BIRD_API_KEY` and `SEND_SMS_HOOK_SECRETS`; see Authentication → Hooks.

**Google and Apple sign-in.** Google (everywhere) and Apple (web) open Supabase's OAuth page in a
browser sheet, and Supabase sends the user back to the app's `redirect_to`. If that address isn't allowed,
Supabase silently falls back to the **Site URL** (default `http://localhost:3000`) and the sheet ends on a
localhost page. In Supabase Dashboard → Authentication → URL Configuration:

- **Redirect URLs (required):** `goodeats://auth-callback` (store builds, TestFlight, the APK), plus `exp://**`
  for Expo Go (which sends `exp://<ip>:8081/--/auth-callback`) and `http://localhost:8081/**` for web dev.
- **Site URL:** `goodeats://` (the app has no website, so any fallback opens the app). This is only a fallback:
  a fallback to `goodeats://#…` still signs in on iPhone, whose sheet closes on any `goodeats://` address, but
  not on Android, whose sheet only finishes on a URL starting with `goodeats://auth-callback`.

Providers:

- **Google:** one Google Cloud OAuth client of type **Web application** with the authorized redirect URI
  `https://ojkctrhedoyndhduuqch.supabase.co/auth/v1/callback`; paste its client ID and secret into
  Authentication → Providers → Google. No iOS or Android client is needed for this browser flow.
- **Apple:** add `com.hjosuh.goodeats` to the Apple provider's **Client IDs**. That's enough for the native
  iPhone sheet, with no secret. Android offers Google and phone sign-in, not Apple. Apple's browser flow needs
  a Services ID (listed **first** in Client IDs), the same
  Supabase callback as its return URL, and a client secret generated from a `.p8` key, which expires every 6 months.

**Photos and egress.** Plates upload at 1080 px wide (JPEG 0.78), plus a 360 px `-thumb.jpg` copy of the food and
selfie photos beside them (`thumbPath` in `lib/imageSource.ts`). The calendar, memories, the feed's "your plates"
strip and a spot's "your visits" load the thumbnails, falling back to the full photo for older plates. Signed photo
URLs are cached on disk by file path (`signedSource`), so photos don't download again after a relaunch. The recs hub
refetches on tab focus at most once a minute (pull to refresh any time).

Use Expo Go on a device for camera + haptics. Web works for auth/UI smoke tests (camera limited).

### Checks

```bash
npm test                 # Node 22.18+; calendar and late plates, notification settings, Apple Music, song previews, place search, map links, keyboard reveal, invites
npx tsc --noEmit
npx expo-doctor
npx expo export --platform ios --platform android --output-dir /tmp/ge-native
```

Database regression checks: run `psql -v ON_ERROR_STOP=1 -f tests/db-policies.sql` against an
empty, disposable local PostgreSQL database only. The test builds an auth/storage fixture, applies
the migrations, checks response/photo/avatar permissions and metadata constraints, then rolls back.
`tests/db-migrations.sh '<conninfo>'` applies every migration on a Supabase-like fixture
(`tests/db/prelude.sql`) and runs `tests/db/test_*.sql` (foodie requests, plate and circle controls,
tags, mentions and the activity inbox, contact matching) in one transaction that it rolls back. Use it
on an empty, disposable database only.

GitHub Actions (`.github/workflows/checks.yml`) runs `npm test`, `tsc`, and both database checks
against a throwaway Postgres 16 on every push and pull request.

### Crash reports and over-the-air updates

- **Sentry** (`@sentry/react-native`, `lib/monitoring.ts`) is off until `EXPO_PUBLIC_SENTRY_DSN` is set, and
  never runs in development. Reports carry the account id only (no IP, name, email or phone) and strip query
  strings from request breadcrumbs. Set `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT` as EAS secrets
  to upload source maps at build time (`app.config.js` adds the plugin only when all three exist). In the
  Sentry project, also turn on **Prevent storing of IP addresses**.
- **EAS Update** (`expo-updates`): `runtimeVersion` uses the fingerprint policy, so an update only reaches
  builds with matching native code. Builds use the `development`, `preview` and `production` channels from
  `eas.json`. Ship a JavaScript-only fix with `npx eas update --channel production --message "<what changed>"`.
  Anything that adds a native module or config plugin needs a new store build.
  An update always replaces whatever came before it, so nobody steps through older ones. Opening the app holds
  the launch screen for up to 5 seconds (`fallbackToCacheTimeout`) while the newest update downloads, then
  opens the version already on the phone if it isn't done. Coming back after a minute or more checks again
  (`lib/appUpdates.ts`) and restarts into it, but only on a main tab with no sheet, plate or keyboard open;
  otherwise it waits for the next return or launch.

## Legal pages

The app's legal links use the published policy pages:

- Privacy: `https://hourzn.github.io/good-eats-policy/`
- Terms: `https://hourzn.github.io/good-eats-policy/terms/`
- Account deletion: `https://hourzn.github.io/good-eats-policy/#delete-account`

`lib/legal.ts` supplies the in-app links. The corresponding source documents in `docs/` should stay aligned
with actual behavior, providers, retention, and permissions, and their effective dates should be updated
when practices change.

Still open: a private support email (contact is a public GitHub issue for now). Confirm regional legal
obligations before publishing.

## Safety and account deletion

Store rules (Apple 1.2 / 5.1.1(v), Google Play UGC) need report, block and in-app deletion:

- **Report**: the `…` menu on others' plates, comments, reviews, lists and profiles, plus `report` on a
  reaction selfie (`components/SafetySheet.tsx`, `lib/safety.ts`). `report_content` stores a row in
  `content_reports`, hides the item from the reporter, and pushes every `app_admins` member. Triage in the
  dashboard: `select * from content_reports where status = 'open'`, then remove the content or user and set
  `status` to `actioned` or `dismissed`. The legal pages promise review within 24 hours.
- **Block**: the app deletes the friendship row, then calls `block_foodie`. Restrictive RLS on posts,
  comments, reactions, reviews, lists, recs and friendships hides both sides; the blocked user can't see the
  blocker's profile. Unblock in Settings or on the profile.
- **Delete account**: Settings → legal → delete account opens a confirm sheet, then calls the
  `delete-account` Edge Function (`verify_jwt` off; it checks the bearer token itself). The user to delete
  comes only from that token, never from the request body, so nobody can delete someone else. It removes the user's storage files, revokes Sign in with Apple
  when given an authorization code, then deletes the auth user, which cascades through every table.
  Apple revocation needs these Edge Function secrets (Dashboard → Edge Functions → Secrets):
  `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` (the `.p8` contents) and optionally
  `APPLE_CLIENT_ID` (defaults to `com.hjosuh.goodeats`). Without them deletion still works but revocation
  is skipped.

## Push notifications

Pushes ("maya just ate 🍽️", nudges) need an EAS project id:

```bash
npx eas init        # writes extra.eas.projectId into app.json
```

Without a project id the app runs normally and simply skips push registration. Android push works in
standalone APKs and development builds, not in Expo Go on Android. It needs two separate Firebase files:

- Download `google-services.json` for `com.hjosuh.goodeats` from Firebase Project settings → General
  and put it next to `app.json` before building. This client config is bundled into the Android app.
- In Expo project settings → Credentials → Android → `com.hjosuh.goodeats`, configure the **FCM V1
  service account key** for the same Firebase project. Keep this private JSON out of the repo;
  it is not the client config or the Google Play submission key.

After installing the rebuilt APK, sign in, allow notifications, and have another foodie send a nudge
while the app is in the background to verify delivery.

**Push alerts settings** — Settings → push alerts opens a small sheet with five switches: new plates,
nudges, comments, reactions & tags, foodie requests, and recs & lists (all on by default). The app asks for
push permission after your first plate (a card on the feed), not at sign-in. They are stored in
`public.notification_prefs` (one row per foodie, own-row RLS, no row means everything on) and enforced on the
server by `private.send_push_to`, which drops recipients who switched that kind off, so a switched-off alert
never leaves the database and the choice holds on every device. Comments and reactions on your plate push
you (`<name> commented on your plate 💬` with the first 120 characters of the comment; `<name> reacted to your
plate 😍`, and a selfie added later pushes once more), opening `/post/<id>`. Your own comments and reactions,
and blocked foodies, never push, and repeat comments from one foodie within 30 seconds send one push.
Plates logged late (see Screens) never push.

A "just ate" push links home and carries the plate's id as `postId`; `pushRoute` (`lib/scores.ts`) opens
`/post/<postId>` for it instead. If you haven't posted for that day yet, the plate screen asks the
`locked_plate` RPC whose plate it is and shows "post to see maya's plate" with an **open camera** button
(filed under the plate's day if it's from an earlier day); posting returns to the plate, now unlocked.

To get an installable Android APK (universal, any device; sideload it, no Play Store needed):

```bash
npx eas build --platform android --profile android-apk
```

The `android-apk` profile in `eas.json` builds an internal `.apk` with the `production` EAS environment
(Supabase vars) and EAS-managed signing. Download the artifact from the build page and open it on the phone
(allow "install unknown apps"), or `adb install good-eats.apk`.

Store releases build and upload in one step (build numbers are managed remotely by EAS):

```bash
npx eas build --platform ios --profile production --auto-submit      # → TestFlight / App Store Connect
npx eas build --platform android --profile production --auto-submit  # → Google Play internal testing
```

### Verified release: December 10, 2026

Both builds below use commit `724ea4e4e2c08fbcf09820e592f9dfb6b6ed7d07` on `editorial-redesign`
(restored colors, recs/visit photos, foodie controls, plate editing/deletion and locked push links).

- **iOS 1.0.0 (21):** [production build](https://expo.dev/accounts/jhou/projects/good-eats/builds/e7c0a753-4361-432b-ada6-91b2c820f2fc)
  is `FINISHED`. Its [submission](https://expo.dev/accounts/jhou/projects/good-eats/submissions/7c799a42-df9e-4f7e-9f67-7f3f2d4c7f31)
  is also `FINISHED`, with no error, completed at `2026-12-10T22:58:33.436Z`.
  Expo's submission record explicitly associates it with build 21 and the commit above.
  This confirms upload to App Store Connect/TestFlight, not public App Store approval.
- **Android 1.0.0 (13):** [APK build / install page](https://expo.dev/accounts/jhou/projects/good-eats/builds/2ca3314b-6f97-4650-85df-aa1056febf59)
  is `FINISHED` using the `android-apk` profile, completed at `2026-12-10T23:13:11.823Z`.
  [Download the APK](https://expo.dev/artifacts/eas/QypmLpz5auojXTLToPtI2NFwd1tb1IrBHUBwUIfPluw.apk).
  The local `~/Downloads/good-eats-v13.apk` matches that artifact byte-for-byte by SHA-256:
  `845948026983c37426cbe3456cabc91792eca095dc203dc8d8bf60ceafa8b8fb`.
  Its manifest identifies `com.hjosuh.goodeats`, version code `13`, version name `1.0.0`;
  ZIP integrity and Android APK signature verification both pass.

Android submits to the **internal** track (`submit.production.android` in `eas.json`). Google Play needs two
one-time steps first: upload the very first `.aab` by hand in Play Console → Test and release → Internal testing,
and give EAS a Google service account JSON key (Play Console access, upload with `npx eas credentials -p android`
→ Google Service Account). Never commit that key.

When the Expo account runs out of free build credits ("This account has used its builds from the Free plan
this month"), build on a Mac instead; local builds use no credits, keep EAS-managed signing and still bump the
remote build number. iOS needs Xcode, CocoaPods and fastlane (`brew install cocoapods fastlane`); Android needs
JDK 17 (`brew install openjdk@17`) and the Android SDK with its licenses accepted.

```bash
npx eas build --platform ios --profile production --local --output ~/Downloads/good-eats-ios.ipa
npx eas submit --platform ios --profile production --path ~/Downloads/good-eats-ios.ipa   # submissions are not limited
JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home ANDROID_HOME=~/Library/Android/sdk \
  npx eas build --platform android --profile android-apk --local --output ~/Downloads/good-eats.apk
npx eas upload --platform android --build-path ~/Downloads/good-eats.apk   # shareable install link, no credits
```

The database sends pushes itself (`private.send_push`, via `pg_net`). The `jhou` Expo account has enhanced
push security on, so Expo answers `403 UNAUTHORIZED` unless the request carries an access token. Production
uses the token of a Viewer-only robot user, **good eats push (supabase)**, stored in Supabase Vault as
`expo_access_token`. To rotate it, create a new token for that robot at https://expo.dev/settings/access-tokens
and run in the Supabase SQL editor:

```sql
select vault.update_secret((select id from vault.secrets where name = 'expo_access_token'), '<new token>');
-- on a fresh project:
-- select vault.create_secret('<expo access token>', 'expo_access_token');
```

Check delivery with `select status_code, left(content::text, 200) from net._http_response order by created desc limit 5;`
(`200` with `"status":"ok"` means Expo accepted the push).

## Supabase

- Project: `ojkctrhedoyndhduuqch`
- All production migrations are applied
- SQL mirror: `supabase/migrations/`, one file per production migration (apply in filename order)
- Feed gating lives in the database: foodies' posts are only readable once `has_posted_today` is true for you

Database changes go through the Supabase MCP server in `.mcp.json`; the Supabase CLI isn't needed.
To add a migration, apply it with MCP `apply_migration`, then save the same SQL as
`supabase/migrations/<version>_<name>.sql` using the version reported by MCP `list_migrations`, so
the folder keeps matching production history. To rebuild a fresh project, apply these files in order
via MCP `apply_migration` or the Dashboard SQL editor.

`20261205072131_memories_and_post_responses.sql` adds the post location/song fields, `post_comments`,
`post_reactions`, and the private `post-reactions` photo bucket
(`20261205072155_fix_reaction_emoji_constraint.sql` corrects its emoji check in production).
Responses inherit the parent post's visibility, including the existing foodies/post-to-unlock rule.
Users can remove their own comments. `20261205080311`–`20261205080326` add 👎, revoke `DELETE` on
`post_reactions`, and refuse to clear a selfie once it is set (a reaction can still swap emoji or selfie).
`20261205115449_no_reactions_on_own_plates.sql` stops anyone reacting to their own plate; older
self-reactions are hidden and locked rather than deleted.
`20261210223341_reactions_can_be_removed.sql` grants `DELETE` back, so the existing `reactions_delete_own`
policy lets you remove your own reaction (the app then deletes its selfie from your own folder).
`20261210225229_reaction_pushes_once_per_foodie.sql` keeps reaction pushes to at most two per foodie per plate
(the reaction, then a selfie added later) by logging sent ones in `private.reaction_pushes`, so removing a
reaction and reacting again doesn't push the owner again.
Plate owners can edit and delete their plates (`posts_update_own`, `posts_delete_own`); comments and
reactions cascade. `20261210223327_plate_owner_deletes_reaction_photos.sql` lets the plate owner delete the
reaction selfies filed under their plate, so `deletePlate` (`lib/posts.ts`) removes those, then the plate
photos, then the row. `20261210223322_locked_plate_teaser.sql` adds `locked_plate(p_post)`: for the author's
foodies only (never your own plates or ones you reported), it returns the author's public profile fields and
the plate's day, nothing about the plate itself.
`20261205080454_post_place_and_song_details.sql` adds the place coordinates/address and the song
artist/artwork columns, each constrained (paired coordinates, Apple-hosted artwork only).
`20261205091455_nudges_ten_per_minute_push_access_token.sql` lets a foodie nudge the same foodie up to 10
times a minute (enforced under an advisory lock in `send_nudge`) and makes `send_push` add the Vault
`expo_access_token` as a bearer token when one exists.
`20261209200405_backdated_plates.sql` adds `posts.backdated` and a CHECK keeping `eaten_on` between
2020-01-01 and tomorrow (UTC), so a plate can be logged for a day or meal that already passed.
`20261209200456_notification_prefs_and_response_pushes.sql` adds `notification_prefs`, sends every push through
`private.send_push_to` (which honours those switches), adds the comment and reaction pushes, and makes
`notify_circle_of_post` skip back-dated plates.
`20261209210256_people_you_may_know.sql` adds the `people_you_may_know(p_limit)` RPC behind the Circle tab's
suggestions: foodies of your foodies first (with up to two mutual names), then other onboarded users in a
daily-rotating order (people who have rated or reviewed a spot first). It skips you, anyone you're linked with
(foodies or a request either way), blocked pairs either way, and `eater_` placeholder accounts. It's a definer
function because friendships are only readable by the two people in them; anon can't call it.
`20261209211418_pymk_rank_on_public_signals.sql` replaces that function so the fill-in order uses only public
ratings and reviews, never posts. Ranking by recent posts would let anyone work out whether a non-foodie had
posted.
`20261228234557_suggest_reviewers_not_strangers.sql` stops filling in with strangers: it returns foodies of your
foodies, or, when you share no one, people who have left public reviews (most first) with a `review_count`.

`20261215010000_circle_requests_addressee_only.sql` (live) closes a hole where either side of a foodie request
could update it: only the addressee can accept, and a trigger keeps the two ids fixed.
`20261215010100_circle_and_plate_controls.sql` rate-limits foodie requests (30 an hour, 100 a day) and comments
(10 a minute, 300 a day), refuses a request when the other person already asked you, adds the `circle` push kind
for request and accept alerts, adds `plate_preview()` (the app's fallback when `locked_plate()` isn't there),
makes "just ate" pushes link straight to the plate, and makes reactions removable (the same grant as
`20261210223341`, so either order works).
`20261215010200_tags_mentions_activity.sql` adds `post_tags` ("ate with", up to 10 foodies a plate, raised to 18 by
`20261223234049_tag_up_to_18.sql`, pushed to each), `comment_mentions` (filled by a trigger from `@handles`, pushed only to people who can see the plate),
`activity_reads` with the `my_activity()` and `activity_unread()` RPCs behind the activity inbox, Realtime on
posts, comments and reactions for the live feed, and `find_foodies_by_phone()` for contact matching (SHA-256
hashes only, 1,000 a call and 3,000 a day, honouring `profiles.findable_by_phone`).
`20261222235442_review_votes.sql` adds `review_votes` (one ±1 vote per person per review, own-row RLS, no voting on
your own review or one hidden from you by a block or report) and `review_votes_for(uuid[])`, which returns up/down
totals and your own vote for up to 100 reviews. **Apply it before shipping a build with review votes**; until then
the thumbs simply don't load.
`20261222235716_helpful_reviews_vibes_dishes_digests.sql` adds review "good for" vibes (`place_reviews.vibes`, up to
5 from a fixed list) rolled up into `places.vibes` by trigger, a plate's dish (`posts.dish`), helpful-first review
order and per-review up/down counts in `place_detail`, `reviewer_stats()`, a `p_vibe` filter on `explore_places`,
a 7-day cap on late plates unlocking the feed, three new push kinds (`reviews`, `digest`, `plans`), a nightly
"your reviews helped" push and a Sunday weekly digest (pg_cron, scheduled only where the extension exists), and
revokes every default table grant from `anon`.
`20261222235818_polls_plans_moderation.sql` adds polls (`polls`, `poll_options`, `poll_members`, `poll_votes`;
members-only RLS, one vote each, only in an open poll) and plans (`plans`, `plan_members` with going / maybe / out),
the `create_poll`, `close_poll`, `create_plan` and `invite_to_plan` RPCs (friends only, 20 people, rate-limited,
pushed as kind `plans`), and the admin queue (`admin_reports()`, `admin_resolve()`), which only app admins can call.
**Apply both before shipping a build from this branch.**
`20261225044217_end_plans.sql` (live) adds `plans.ended_at`, `plans.plus_ones` and `plan_members.attended`, and the `end_plan` RPC:
whoever made a plan can end it once it has started, saying who came and naming up to 10 plus ones, and call it again to
change that. Answers and invites stop once a plan has ended. The app
reads the new columns whenever it loads a plan.
`20261225051012_everyones_plus_ones.sql` (live) adds `plan_members.plus_ones` and the `set_my_plus_ones` RPC, so anyone marked as
having come can name up to 10 people they brought. The planner's own stay in `plans.plus_ones`, which older app versions
read and write.
`20261223081856_request_reminders_and_reported_photos.sql` gives foodie requests a playful push title picked at random
(`private.notify_foodie_request`), sends one reminder for a request left unanswered for a day (pg_cron, 22:00 UTC, only
where the extension exists), and lets app admins open a reported plate's photos while the report is open.
**Apply it before shipping an app update from this branch**; until then admins see no photo on others' reported plates.
`20261224150556_stop_request_spam.sql` (live) stops add, cancel, add again from spamming someone. Requests are counted from
`private.foodie_request_log`, which cancelling doesn't touch (still 30 an hour and 100 a day, plus 3 a day to the same
person), and `private.first_alert_today` limits request, accept, list invite and plate tag pushes to one a day per
person and thing. Both logs clear after a day (pg_cron, hourly). It also holds the request and accept push lines. It
needs no app update.
`20261225034222_gym_nudge.sql` (live) adds the `gym` nudge ("go gym go go go 💪") to `send_nudge` and the `nudges.kind` check.
**Apply `20261215010100` and `20261215010200` before shipping a build from this branch**; the app selects their
columns and calls their functions. The four `20261210…` files from the editorial redesign define different objects
from these three, so they can be applied before or after them.

`20261205072137_profile_avatars.sql` adds the public `avatars`
bucket (JPEG, 2 MB, owner-only writes under `<user id>/`) and constrains `profiles.avatar_url` to a
path in the owner's own folder, so profiles can't point clients at arbitrary URLs. The app builds the
public URL from that path; each upload gets a new file name, so cached avatars never go stale.

**Cuisine labels** (`20261229054129_better_cuisine_labels.sql`): `places.map_cuisine` is what a spot's name or the map
says it serves, and `places.cuisine` is the label people see: the reviewers' most common pick, else that guess. A name
that plainly says boba, coffee, ice cream, donuts or juice keeps that label until three reviewers agree on a country.
The rules live twice, in `lib/spotKind.ts` and `private.cuisine_rules`; `tests/cuisines.test.mjs` fails if they differ.
Apply this migration before shipping an app version that has it: the app sends `upsert_place` two new arguments.

**Recs** live in six migrations:
- `20261205134106_recs_places_ratings_reviews.sql`:
  - `places`: one row per venue, keyed by its OpenStreetMap `N/W/R` ref or (since the migration below) its Apple Maps `apple:<id>` ref.
  - `place_ratings`: one score per person per spot, 1.0–5.0 in 0.1 steps, with a history table.
  - `place_reviews`: 2–6 photos are required. Each photo must already be in the reviewer's own folder of the public `review-photos` bucket. Reviews can also carry up to 5 dishes, a price and a cuisine.
- `20261205134347_recs_lists_and_recs.sql`:
  - `place_lists`, `place_list_items` and `place_list_members` hold "want to try" and custom lists, which can be shared with foodies or made public.
  - `place_recs` holds recs sent to foodies, with a push.
  - `app_admins` controls who can feature lists.
- `20261205134737_recs_rpcs.sql`: the read RPCs (`place_detail`, `explore_places`, `trending_places`, `circle_favorites`, `my_taste_matches`, `recent_reviews`, `browse_lists`) and the write RPCs (`upsert_place`, `save_review`, `set_want`, `send_place_rec`, `feature_list`).
- `20261205134906_circle_favorites_min_score.sql`: "your circle loves" only shows spots with a circle average of at least 3.5.
- `20261205145507_places_apple_source_and_dedupe.sql`: adds the `apple` source. `upsert_place` accepts `apple:<id>` refs and reuses a spot with the same name within 150 m, so one restaurant found through both maps is one place. `place_scores_by_ref` reads both kinds of ref.
- `20261205202419_ratings_public.sql`: `place_ratings` can be read by every signed-in user (it used to be limited to you and your foodies). Inserts, updates and deletes are still owner-only.

How scores work:
- **avg** is everyone's average.
- **circle** is the average of your foodies' scores.
- **Taste match** is `100 × (1 − mean |your score − their score| / 4)` over at least 3 spots you've both rated.
- **Trending** weighs the last 14 days of ratings, reviews (×2), plates and list saves.

Privacy:
- Reviews and the scores attached to them are public to signed-in users.
- Ratings are public: any signed-in foodie can see anyone's scores, on their profile and on each spot's page, whether or not you are foodies. Only the owner can change or remove a rating.
- Foodie requests can be declined, and a request you sent can be cancelled. Both delete the pending request, so neither side sees it anymore; the server only remembers for about a day that it was sent, to limit repeats. Removing a foodie deletes the friendship the same way, without telling them. Only your circle's taste match stays private to foodies.
- Rating a spot removes it from your want-to-try list.
- Deleting a review keeps your score.

Featured lists are set with the sparkle button in the header of a public list, by an admin. To make someone an admin, run this in the Dashboard SQL editor:
`insert into public.app_admins (user_id) values ('<user uuid>');`

## Screens

- Auth / onboarding (Apple, Google or phone code, then username claim, then an optional “find your foodies” step that checks contacts)
- Feed — a strip of your plates from today, then everyone’s 4:5 meal photos, yours included, newest first, with a selfie inset; tap either photo to swap them (here, in post details and full screen). Locked until you post today. Plates eaten from 10pm to 4am get the “late night grubby” tag; a plate logged late shows “added late” instead of a time. Requests waiting on you sit at the top (and count on the Circle tab), a “how was it?” row asks for a score after you post at a spot, and the feed reloads when you come back to the app or the day changes. On iPhone, posting your third plate brings up Apple’s rating popup once you’re back here, then at most every 90 days (`lib/rateUs.ts`); Apple never shows it in TestFlight, and Android builds leave it out until the app is on Google Play
- Going back — swipe left to right. Pushed screens use the system gesture; plates, full-screen photos and the camera (before the first photo) use `components/ui/SwipeBack.tsx`. Forms and a plate being written only close with their button, so a stray swipe can't lose them
- Post details — open a plate with "react · comment" (or long-press its photo; plates without a selfie open on tap), comment, or react with an emoji (😍 😋 🤤 🔥 😂 👏 👎) and an optional selfie (front camera only, no library photos); a reaction can be changed or removed (and you can't react to your own plate), tapping a reaction selfie springs it open in a circle with its emoji, the reaction and comment boxes scroll into view above the keyboard, and the location and song open from the plate; scroll down for the next loaded plate. Tapping someone else's name or photo (the plate's author, a commenter, a reaction, or the name under a reaction selfie, and in the feed the author and comment-preview names) closes the plate and opens their foodie profile. Your own plates (in the feed, post details and the calendar) have a **…** menu to edit the caption, location, song or who you ate with, or delete the plate along with its photos, comments and reactions
- Capture — food → selfie → caption, optional location (search or drop a pin on a map) and song (search Apple Music on iOS and Android); post as many times a day as you like. Nearby spots are listed inside the location picker; one tap picks one. Posting returns to the feed, including when a spot is attached. Missed a meal? Tapping the meal and time at the top of the review (or tapping an empty calendar day) files the plate under another day and meal; see below.
- Circle — invite a foodie (share sheet or copy link), find foodies (someone who sent you a request shows **accept** in search), requests (accept or decline, cancel ones you sent), remove a foodie (after a confirm; they aren't told), nudge foodies (5 preset nudges, spam away: up to 10 per minute per foodie); each foodie shows your taste match, and tapping one opens their recs profile. At the bottom, **people you may know** suggests up to 12 people to add: foodies of your foodies first ("foodies with maya and 2 more"), then other users so a new account always has someone to add
- Eats — the center tab opens Capture instead of switching tabs
- Recs — the hub, top to bottom:
  - search spots; results nearest first, with your, circle and average scores
  - an explore map row
  - a been, want-to-try and lists row
  - recs sent to you, with the sender's note
  - your circle loves
  - trending near you
  - featured lists
  - taste twins
  - fresh reviews (three or more photos show as a mosaic with a "+N" tile; tapping a review opens it on its spot's page)
- Explore — a full-screen map (Apple Maps / OpenFreeMap on Android) with a **rated by circle / explore** toggle:
  - **rated by circle** shows spots your foodies have rated, as score pins (yours, else your circle's, else the average).
  - **explore** shows every restaurant, café and bar on the map. Rated ones keep their score pins, and the rest show an emoji badge for what they are (☕ café, 🍕 pizza, 🍸 bar, 🍣 sushi…). The first switch searches the area in view, and after the map moves a **search this area** pill searches again (on a map wider than about 28 km it asks you to zoom in first).
  - Every pin carries its lowercase name, like the labels on a maps app. `lib/mapLabels.ts` lays the pins out (rated and selected spots first) so pins and names never overlap, putting a name below, right, left or above its pin, wherever it fits on screen. Where it's too crowded for another name, a spot joins the nearest pin, which then reads "cobblestones +3"; tapping it zooms in on those spots and lists them in a "4 spots here" card. What a spot is comes from `lib/spotKind.ts`: its saved cuisine, else a well-known name, else the map's cuisine tags, else its name, else the map's category.
  - Filters: cuisine (66 in groups, `CUISINE_GROUPS` in `lib/scores.ts`; japanese also finds ramen and sushi), circle 4+, **has reviews**, want to try, 🌙 late night and $–$$$$. They describe rated spots, so while a filter is on only rated spots show. **has reviews** keeps the spots someone reviewed on Good Eats (Apple Maps and OpenStreetMap don't share review data), and tapping a row in list mode then opens its reviews.
  - Tap a pin (or its name) for a card: the name, "🍣 sushi · $$ · address · distance", the score or "no ratings yet · be the first", save to want-to-try, and action pills: **reviews** (with how many), **information**, **directions**, **call** and the **website** (when the map knows them). An unrated spot is added to Good Eats when you open or save it.
  - **reviews** opens the spot's reviews on Good Eats (`app/reviews/[placeId].tsx`), most helpful or newest first, with **write a review** and **see google reviews**, which opens the spot on Google Maps.
  - **information** shows what the maps know about the spot. On iPhone (iOS 18 and later) that is Apple's own place card inside the app (photos, the Apple Maps rating, hours, phone and website); on older iPhones it opens the spot in Apple Maps, and on Android the spot's Google Maps page (Google's rating and reviews).
  - The **list** pill (with a count) flips to a list mode, sorted by score in circle mode and by distance in explore, and back to the map. Rows show the same emoji and kind.
  - Without a map (web, or Android without a key) the same toggle drives a list of spots near you.
- Spot — name, cuisine, price and tags; your, circle and average scores; your visits (tap one to see its photos full screen); the rate sheet (1.0–5.0 slider plus ± 0.1 steps); want to try; add to a list; send to foodies; open in maps; "what to order" (most-mentioned dishes); reviews; everyone's ratings (your circle first, "see all" past 8); and plates posted there
- Review — score, text, 2–6 photos (camera or library), up to 5 dishes, price and cuisine; editable and deletable
- Review votes — every review card (spot page, recs hub, profiles) has 👍 / 👎 "helpful?" pills with counts. Tap again
  to take a vote back, or tap the other thumb to switch. You can't vote on your own review (you see its counts once
  someone has voted). Counts are public, who voted is not. Cards on one screen fetch their counts in one batched
  `review_votes_for` call (`lib/reviewVotes.ts`), votes show instantly and roll back if saving fails
- Tutorial — a 10-page swipeable tour (`app/tutorial.tsx`, copy in `lib/tutorial.ts`) covering posting, post to
  unlock, reactions, the circle, rating and review votes, recs and the profile. It opens by itself once per account
  on each phone (from the feed), from the feed's welcome tip, and any time from Settings → help → how to use good eats
  Each page is a small working drawing (`components/tutorial/`) that plays when you reach it and asks you to try it:
  snap a plate, unlock a friend's, react, nudge, rate, save a spot, fill a calendar day. The page before the last asks
  for 3 invites: **send an invite** opens the share sheet, the contacts link picks someone and opens a text to them, and
  each one fills a seat on a glass pass (`components/InvitePass.tsx`). It can be passed with **maybe later**.
  The glass is drawn from gradients over colored light, so it looks the same on every phone; the buttons
  (`components/ui/Glass.tsx`) use Apple's own glass on iOS 26. With reduced motion on, the
  drawings skip their movement and the haptics that go with it
- Haptics — one vocabulary in `lib/haptics.ts` (`buzz.soft`, `tick`, `tap`, `pop`, `knock`, `celebrate`…), with timed
  patterns in `lib/hapticPatterns.ts`. `Button` gives a soft touch when its handler has none. Settings → touch turns
  them all off
- Polls — "where should we eat?": pick 2–4 spots and up to 20 foodies, voting closes in 2 hours to 3 days. Vote,
  change or take back your vote while it's open, see who's still deciding, and turn the winner into a plan or open
  directions. Start one from a spot page or the Circle tab's **plans & polls** section
- Plans — a title, a time (day chips for the next two weeks and a 15-minute stepper; no native date picker, so it
  ships over the air), an optional spot and up to 20 foodies. Everyone answers going, maybe or can't; anyone in the
  plan can invite more of their foodies. After the plan's day, it shows the plates its people posted at that spot.
  Once it has started, whoever made it can **end plan**: check off who came and type in plus ones who aren't on the app.
  After that, everyone who came can add their own. Each plus one sits under whoever brought them, joined by a thin line.
  A plan of theirs that was never ended stays on the Circle tab asking **who came?** for 30 days
- Helpful reviews — reviews sort most helpful first (toggle to newest). Profiles show "n reviews · n found helpful"
  and a top reviewer label at 10 thumbs up. Reviewers get one nightly push when their reviews were voted helpful
- Vibes — reviews can tag what a spot is good for (date night, vegetarian, groups, cocktails…); the spot shows its
  most-picked vibes, and the explore map filters by one ("✨ good for")
- Dish — "what did you get?" on a plate feeds the spot's "what to order"; on a friend's plate at a rated spot,
  **want to try** saves the spot in one tap
- Wrapped — from the You tab. **Year** plays a full-screen story (`app/wrapped/[year].tsx`) told with your own food
  photos on plain colors: lift the lid off your top plate, drag plates around, guess your top meal, tap months, spots and
  foodies for a plate from each, watch a night-time earth fly to each city you ate in and drop a pin on every spot (drag to spin it, pinch to zoom), see how many plans actually happened and who showed up, take bites out of your favorite cuisine, swipe through the year, and slice a plate in two for
  your food personality, what makes you it, and what someone like that is like. It ends on a card in four designs (receipt, menu, photo, bento). Tap to move, hold
  to pause, share any slide as an image; slides with nothing to say are skipped, and a missing photo leaves plain color.
  The globe is one page in a web view (`components/wrapped/globePage.ts`) with its picture and city list in `lib/globe`, so it needs no map service: NASA
  Black Marble and Blue Marble, Natural Earth coastlines, and GeoNames cities (CC BY 4.0). A spot is named after the city that pulls hardest within 60 km.
  It has no music: Apple doesn't allow song previews behind photos (guideline 5.2.5). **Months** has one shareable card a month, the size of a phone story: your best plate, a calendar with a photo on each day you posted (tap one to make it the cover), and what stood out. Quiet months show larger photos instead of a calendar. Only years and months with plates are offered
- Weekly digest — a Sunday push with your circle's week: plates, new spots, top-rated spot
- Reports queue — app admins see Settings → admin → reports queue: open reports grouped by what was reported,
  with a preview, and **dismiss** or **remove**
- Lists — your been, want-to-try and custom lists, plus shared and featured lists. A list shows ranked spots with scores. Spots are added from a spot's "add to list" sheet. You can edit a list, share it with foodies (they can add spots too), make it public, or feature it (admins)
- Foodie profile — top spots, all rated spots, their reviews (3 shown, "see all" for the newest 30; the count is their full total) and their lists, visible to everyone; taste match once you are foodies. **add foodie** sends a request, which you can cancel; an incoming request shows **accept** and **decline** buttons; the **foodies** button removes them after a confirm
- You — an open profile header with a tappable profile photo (take, choose, or remove) over meal, foodie and spot counts (tap foodies for a searchable list of everyone you're foodies with), a been, lists and food map row, month-grouped Memories and a photo Calendar with daily plate counts, where an empty day (today or earlier) is tappable to add a meal you missed; load older months without a 36-post cutoff
- Save your own photos — the `…` menu on any plate of yours (feed, plate viewer, memories, calendar) saves the full-size food photo or selfie to the phone (`lib/savePhoto.native.ts`). It asks for add-only photo access on iPhone, nothing on Android 11 and newer, and never reads the library. `expo-media-library` is native code, so it needs a new build
- "Ate with" — tag up to 18 foodies when posting (or later from the **…** menu); the plate shows "with maya &
  ben" and lands on their calendars too. A tagged foodie taps "you" on the plate to take themselves off it.
- @mentions — type `@` in a comment for suggestions from your foodies and the thread; handles in comments
  are tappable.
- Activity — the bell on the feed: reactions, comments, mentions, tags, foodie requests, recs, shared lists
  and nudges, grouped by day, with an unread badge. Works with pushes off.
- Find friends — match your contacts' phone numbers (hashed on the phone) against Good Eats accounts, with a
  switch to stop people finding you by your number.
- Food map — from the You tab: a heat map of where you eat most (MapLibre in a web view on both phones,
  since Apple Maps has no heat layer) and your spots ranked by plates, for this month, this year or all time.
- Settings — a borderless list: username, display name (edit in place), appearance, push alerts (a sheet with a switch per kind), song previews (sound on or off), blocked foodies, help (replay the tour, invite friends), legal links + delete account (confirm sheet), sign out, app version and when the running over-the-air update was published

On startup, auth routing waits for both the saved session and that user's profile before choosing
home or username onboarding. The launch screen matches the app icon (the white "good eats." wordmark on
teal, in light and dark mode) and stays up through all of that: `app/_layout.tsx` holds the native splash
until the first screen (feed, login or onboarding) has landed, then fades it. `BrandSplash` draws the same
screen underneath, so the hand-off is seamless, web gets a splash too, and after 4 seconds on a slow network
it shows a small spinner instead of looking frozen. The splash art is `assets/images/splash-icon.png`; the
colour and size are in the `expo-splash-screen` plugin in `app.json` (keep `imageWidth` in step with
`BrandSplash`). Splash changes are native, so they need a new EAS build.

Staying signed in: the session is refreshed only while the app is in the foreground, and right away on
resume (`AppState` in `lib/supabase.ts`). If a refresh fails on a bad connection, auth-js keeps the user
signed in but, for the next 60 seconds, has supabase-js send requests with only the anon key. Uploads and
inserts then fail RLS ("new row violates row-level security policy") and reads come back empty.
`lib/sessionFetch.ts` wraps the client's fetch so a signed-in user's request never goes out anonymously.
It retries the refresh once (shared across requests, at most every 10 seconds). If the session still can't
be recovered, it fails with "can't reach good eats right now…" (or "sign in again…" when the session is gone).

The calendar uses each post's saved `eaten_on` date, not the viewer's time zone. It shows the current
month and months containing plates; tapping a date starts at that day's newest plate.

**Logging a meal you missed** — tap an empty day in the calendar (today or any earlier day since 2020) and
Capture opens for that day. The camera then shows a "when" chip and the review shows the meal and
day in its top bar; both open `WhenSheet`, a month grid plus breakfast / lunch / snack / dinner / late night. A plate
keeps its day in `eaten_on` and its meal in `local_hour`; a late plate is filed under that meal's
representative hour (8, 12, 16, 19, 23), so it lands in that day's calendar cell. `filePlate` in
`lib/meals.ts` decides the filing and is unit-tested. A meal that hasn't started yet today can't be chosen.
Leaving the day and meal alone files the plate at the moment it is posted, as before. A late plate is flagged
`backdated` (shown as "added late"), never sends a push, and, like any plate, is visible to foodies only on a
day they posted too; a late plate for today still unlocks today's feed. After posting a past day you land
on the You tab with that month open (`lib/plateReveal.ts`).

**Locations** are chosen in `PlacePicker`: search for a place, or tap / long-press the map to drop a
pin (drag to adjust). A tap on a venue's spot snaps to that venue; anywhere else the pin keeps its
spot and is named by the nearest street. The map is Apple Maps on iPhone (react-native-maps) and, on Android, MapLibre with free
OpenFreeMap tiles in a web view (`components/MapWebView.tsx`, no key). Location permission is requested only when the picker opens, and only to
centre the map; declining still allows searching and tapping the map. Tapping a place on a plate
opens `PlaceViewer`: a small map plus **Open in Maps** (Apple Maps, or the default maps app through a
`geo:` link on Android). Older plates that only stored a name open a maps search instead.
Place search uses the public [Photon](https://photon.komoot.io) geocoder (OpenStreetMap data, no key), and on
iPhone also Apple Maps through the local `modules/place-search` Expo module (`MKLocalSearch`, no key), because
OpenStreetMap misses plenty of small restaurants: "lanxang star restaurant" finds Lanxang Star Restaurant in
Dracut, MA, from Lowell or from New York. Both maps are asked at once and merged; a venue found by both is
listed once. Apple places are rated by their `apple:<id>` ref, which Apple provides from iOS 18; Android
and web search Photon only.
When the device location is known, results are nearest first and food spots win: in Lowell, MA, "china"
lists China Buffet and China Star before China the country. `lib/places.ts` keeps only names that match
every typed word (or the telling ones, so a half-typed name still finds its spot), ranks restaurants, cafés,
bakeries and bars ahead of other places, puts states and countries last, drops duplicates (one building
returned once per address), and each row shows how far away it is (miles in the US and UK, km elsewhere).
Without a location, the maps' own order is kept.
Photon's public instance is fair-use only, so it is debounced and the picker shows the required credit;
for heavier traffic point `PHOTON` in `lib/geocode.ts` at your own instance.

The explore map's **explore** mode comes from the same places: on iPhone, Apple Maps' points of interest in
the box (restaurants, cafés, bakeries, bars, breweries; markets and grocers are left out, and one storefront
listed twice shows once), with each spot's category, phone and website, searched on demand because Apple
throttles to about 50 searches a minute. Elsewhere it asks OpenStreetMap's [Overpass API](https://overpass-api.de)
for the box (up to 200 spots, nearest the middle first), reading `amenity`, `cuisine`, `phone` and `website` tags.

Yelp and Google star ratings are not shown on the card itself. Both need a paid, server-side API key
(Yelp Fusion; Google Places with billing), and their terms limit caching and require their branding next to
the number. Instead the **information** pill opens the maps' own page for the spot (Apple's place card, or its Google Maps page),
and **see google reviews** on a spot's reviews opens Google Maps.

**Songs** are searched in `SongPicker` through Apple's public iTunes Search API (no key) and stored
with title, artist and artwork on iOS and Android. Tap **search apple music** on the capture review screen,
then select a song to attach it. Searching and preview playback do not require the Apple
Music app or a subscription. Tapping the song on a plate opens it in Apple Music (or the web).

On iOS and Android the song's Apple preview plays (looped, faded in) while its plate fills the screen, once someone has turned the sound on,
in the feed and in the plate viewer; `SongPreviewProvider` keeps one shared `expo-audio` player and the
newest screen to claim a song wins. The clip URL is looked up at play time with the iTunes lookup API
(`lib/songPreview.ts`, cached per song), so nothing extra is stored. Previews follow the iPhone silent switch,
stop in the background and pause other audio while playing; the speaker / mute button next to the song (and
Settings → song previews) turns the sound on or off (it starts off), and the choice is remembered on the phone. Android uses media volume even when the ringer is silent or on vibrate. Some songs or regions have no preview.
Builds made before `expo-audio` was added cannot play previews.

**Invites** — every share button goes through `shareInvite` in `lib/sendInvite.ts`, and an invite is a link with nothing
beside it, because Messages gives words and pictures bubbles of their own. The link is the foodie's personal one,
`https://<site>/<username>-<code>`, from the `my_invite_link` database function. Its page (`invite-page/`, on Expo
Hosting) carries the preview tags, and the preview's picture is drawn by the `invite-card` edge function: their
pop-out photo, "saved you a seat" and a drawn button. Both ask `invite_from_code`, which gives a username and photo to
whoever has the code and nothing without one. The page sends iPhones to the App Store and Android phones to the
download, so the app itself never names Android or links to TestFlight (App Review guidelines 2.3.10 and 2.2).

Offline, or while `private.invite_site` is empty, the app sends `DOWNLOAD_PAGE` (`get/index.html` in
`hourzn/good-eats-policy`) with `#username` instead, which is also one bubble with a plain picture. After each Android
build, change the APK link in `get/android/index.html` there. To put the personal links up, in this order:

1. Merge `get/card/` in `hourzn/good-eats-policy` (the drawing code and fonts `invite-card` loads and checks).
2. Apply `20261228225943_personal_invite_links.sql`, then deploy `invite-card` with `verify_jwt` off.
3. In `invite-page/`: `npx expo export -p web`, then `eas deploy --prod --environment production`. It uses this
   project's `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
4. Check a link by hand, then put the page's address in `private.invite_site` (see the migration). Links start going
   out then. It is `https://good-eats.expo.app` now, so after changing the page only step 3 is needed. The app only accepts `*.expo.app` addresses (`PERSONAL_LINK` in `lib/invite.ts`).

`textInvite` uses the system contact picker, which on iPhone needs no contacts
permission; the picked name and number stay on the phone. Nobody can tell the app whether a text was really sent, so
coming back from Messages counts as an invite. Links from older versions go through the
`invite` edge function (`verify_jwt` off), which opens the app on Android when it's installed and otherwise sends
people to that page. `app/+native-intent.tsx` turns `goodeats://invite/<username>` into the Circle tab with that
username searched, after sign-in and onboarding if needed.

Opening someone's invite is asking to add them, so the foodie request is sent without another tap: on the sign-up
friends step for someone new, on the Circle tab for someone signed in (and if the inviter had already asked, it is
accepted). A typed username still needs the **add** tap. The invite outlives an install through the clipboard: the
page copies the invite link when a download button is tapped, Android reads it once on the friends step
(`readCopiedText` in `lib/clipboard.ts`, `inviteFromText` in `lib/invite.ts`), and iPhones show Apple's paste button
there instead (it takes the link or a whole copied message), because reading without a tap makes iOS ask "allow paste?". Neither phone gets an install referrer from
TestFlight or a sideloaded APK, so there is no fully silent way on iPhone; the page's "add @them" button stays as the
fallback.

### Android maps

iPhone uses Apple Maps. Android draws the place, picker and explore maps with MapLibre GL JS and
[OpenFreeMap](https://openfreemap.org) tiles inside `react-native-webview` (`components/MapWebView.tsx`,
`PlaceMap.android.tsx`, `recs/ExploreMap.android.tsx`), so no Google Maps key or billing is needed. Explore pins
use the same `lib/mapLabels` layout as iPhone, drawn as HTML markers. `GOOGLE_MAPS_ANDROID_API_KEY` in
`app.config.js` is optional and unused by the in-app maps.
Maps, location permission and the picker are native changes, so ship them with a new EAS build.
The same goes for `expo-audio` (song previews), `expo-clipboard` (copy invite link) and the
`modules/place-search` Apple Maps module (builds without it fall back to Photon and Overpass).

## Project layout

```
app/
  (auth)/            login, phone code, onboarding
  (tabs)/            index (Feed), manage (Circle), eats (opens Capture), recs (Recs hub), profile (You)
  +native-intent.tsx routes goodeats://invite/<username> links to the Circle tab
  capture.tsx        camera → selfie → review, full-screen modal
  settings.tsx       pushed from the You tab
  reviews/[placeId]  a spot's reviews, opened from the explore map
  explore.tsx        explore map: rated by circle / explore, labelled pins, spot card actions, search this area, list mode (list fallback without maps)
  place/[id]         spot page; review/[placeId] write or edit a review
  post/[id]          one plate, opened by a comment or reaction push (goodeats link /post/<id>); says "post to see" when still locked
  activity.tsx       activity inbox; find-friends.tsx contact matching; food-map.tsx heat map
  list/[id]          a list ('been' and 'want' are virtual ids); lists.tsx all lists
  foodie/[id]        a foodie's recs profile and taste match
components/
  navigation/        AppTabs.ios.tsx (native tabs), AppTabs.tsx (pill tab bar)
  ui/                Screen, Button, TextField, Segmented, Sheet, Toggle, Avatar, PressableScale, Icon
  MealPhoto, PostItem, PostViewer, PostResponses, ReactionPeek, SelfieCam, ProfilePhoto, PlateArchive, PhotoViewer, NudgeSheet, PushBridge, NotificationSettings, WhenSheet
  BrandSplash        the launch screen drawn in JS (matches the native splash)
  PostMetadata, PlacePicker, PlaceViewer, PlaceMap (.native.tsx wraps react-native-maps; .tsx is the web stub), SongPicker, AttachmentRow
  recs/              kit (ScoreBadge, PlaceRow, ListShelf, Tile, PersonRow…), RatingSlider, RateSheet, SendRecSheet,
                     AddToListSheet, ListFormSheet, ReviewCard, ExploreMap (.native.tsx map; .tsx returns null)
contexts/            AuthContext, ThemeContext (useTheme, makeStyles), SongPreviewContext (song preview playback)
constants/theme.ts   palettes, spacing, radii, type, motion, layout caps
app.config.js        adds the Android Maps key and `extra.hasGoogleMapsKey` to app.json at build time
lib/                 supabase client (+ sessionFetch: refreshes a lost session instead of sending a signed-in request anonymously), uploads, signed photo URLs, avatars, meals (meal slots, late-plate filing), plateReveal, notificationPrefs, push, haptics,
                     places (Photon/Apple/Overpass parsing, merging, nearest-first ranking, distances, map links), geocode, userLocation, openMaps, mapsSupport,
                     spotKind (emoji + kind of a spot), mapLabels (explore pin layout, "+n" groups, tap hit-testing),
                     postMetadata + music (song search), songPreview (preview lookup, visible post),
                     invite (invite links), clipboard, reveal (keyboard scroll maths),
                     recs (places, ratings, reviews, lists, recs, explore RPCs), scores (score maths, taste labels,
                     map boxes, push routes), confirm (cross-platform confirm dialog),
                     plates (edit/delete), plateQueue + retry + draftFiles (offline posting queue), activity,
                     mentions, contacts + phoneNumbers, foodMap, journey (spots to cities, for wrapped's globe), recap (wrapped's numbers and slide order), wrapped (loads them), useStorySong, shareView, search, monitoring (Sentry)
supabase/migrations/ schema, RLS, push triggers, nudges
supabase/functions/  invite (public redirect for old invite links), invite-card (preview pictures), delete-account, send-sms
invite-page/         the web page behind personal invite links (its own small Expo web project)
modules/place-search/ local Expo module: Apple Maps place search, area spots and Apple's place card on iPhone (Swift, MapKit)
```

## Design rules

- **Theme:** build styles with `makeStyles((c) => …)` and the tokens in `constants/theme.ts` (`space`, `gutter` = 20, `radii`, `type`, `motion`). Never hard-code colors; every palette key exists in light and dark.
- **Editorial look:** type, whitespace and photos carry the hierarchy, not boxes. Lists sit straight on the canvas with hairline dividers (`Card` is a plain wrapper; `TileRow` for segmented stats), with no bordered cards. Serif (`type.display` / `title` / `place` / `figure`) is for screen titles, spot names and numbers; sans for body, handles, meta and buttons; `type.eyebrow` for section labels. Photos use `radii.photo` (5). Scores use `ScoreBadge` (a teal-tinted pill for 4+, outlined for 3+, quiet below). Repeated row actions are `variant="plain"` accent text buttons. Inputs and segmented controls are borderless fills (`TextField tone="raised"` / `Segmented tone="raised"` inside sheets).
- **Screens:** wrap pages in `Screen` (`scroll`, `tabbed`, `flush`). It pads with `useSafeAreaInsets()` (the native `SafeAreaView` reports no top inset inside the full-screen capture modal), leaves room for the tab bar, and centers content in a column capped at `maxContentWidth` (560).
- **Widths:** size anything from `useContentWidth()`, not the raw window width, so tablets keep phone proportions. Give a `flex: 1` TextInput `minWidth: 0` or it overflows narrow phones.
- **Photos:** private bucket, so images load through signed URLs cached in `lib/photos.ts` (cleared on sign out). Use `imageFade()` for expo-image transitions (native only).
- **Loading:** first loads show `Skeleton` / `Bone` placeholders (`components/ui/Skeleton.tsx`) shaped like the content, not spinners; refreshes keep what is already on screen. Spinners are only for actions and boot.
- **Optimistic updates:** reactions, comments, display name, foodie add/accept/decline and nudges update on tap, then roll back with an error and `buzz.error()` if the server refuses.
- **Haptics:** `buzz` in `lib/haptics.ts` — `tick` for a changed choice, `tap` for a physical action (shutter, swap, flip), `success` / `error` for results the user is waiting on. Never on mount, scroll or refresh.
