# Good Eats release checklist

## Finished

- [x] Add in-app reporting and blocking.
- [x] Add in-app account deletion, limited to the signed-in user's account.
- [x] Verify deletion removes the user's records and files without deleting another user's data.
- [x] Publish privacy policy and terms at the supplied URLs; update the app links.
- [x] Build iOS build 13 and schedule its EAS auto-submit.
- [x] Build and download the Android APK to `~/Downloads/good-eats-policy-links.apk`.
- [x] Pass TypeScript check and all 44 tests.
- [x] Review, commit, and push the release changes.
- [x] Update support links to `hourzn/good-eats-policy`.
- [x] Return to the feed after posting instead of automatically opening a spot/rating modal.
- [x] Enable Android song selection and preview playback; remove Android's unconfigured Apple sign-in option.
- [x] Pass TypeScript, all 46 tests, and iOS/Android bundle exports for these fixes.
- [x] Build iOS build 14 and successfully upload it to App Store Connect.
- [x] Make Android maps work without a Google key (MapLibre + OpenFreeMap in a web view) and update the legal pages.
- [x] Build iOS build 15 and schedule its EAS auto-submit.
- [x] Fix Android place search (Photon blocked the default client) and show food-spot dots on Android maps.
- [x] Build Android versionCode 7 and download the verified APK to `~/Downloads/good-eats-v7.apk`.
- [x] Add push alerts settings: a small sheet with switches for new plates, nudges, comments & reactions, and recs & lists, enforced on the server.
- [x] Push the plate owner when someone comments or reacts; the alert opens that plate.
- [x] Let users add a missed meal: tap an empty calendar day, or use "log a different day or meal" when posting; pick the date and meal, and the plate lands in that day's calendar cell.
- [x] Add song-preview mute: a "song previews" switch in Settings and a speaker/mute button on the post (remembered on the phone).
- [x] Apply both new Supabase migrations to production (they are live now).
- [x] Pass TypeScript, all 59 tests, and iOS/Android bundle exports for these features.
- [x] Update the privacy policy and terms in `docs/` for these features.
- [x] Tap someone's name or photo on a comment, reaction, plate or feed card to open their profile (add them as a foodie from there).
- [x] Show a foodie's reviews on their profile (review names on spots and the recs hub already open profiles).
- [x] Add "people you may know" to the bottom of the Circle tab: foodies of your foodies with mutual names, topped up with other users.
- [x] Apply the `people_you_may_know` Supabase migrations to production (both live now; suggestions never leak who has posted) and disclose suggestions in the privacy policy.
- [x] Pass TypeScript, all 60 tests, and iOS/Android bundle exports for these features.
- [x] Commit and push these features (`f55f15a` on `main`).
- [x] Build iOS build 16 and submit it to App Store Connect (EAS submission finished).
- [x] Build Android versionCode 8 and download the verified APK to `~/Downloads/good-eats-v8.apk`.
- [x] Fix "new row violates row-level security policy" when posting after the app sat in the background: refresh the session on resume, and never send a signed-in request without the user's token (recover it first, or show "can't reach good eats right now").
- [x] Pass TypeScript and all 64 tests for this fix.
- [x] Commit and push the fix (`0a46fd3` on `main`).
- [x] Build iOS build 19 on this Mac when Expo's free build credits were exhausted and submit it to App Store Connect ([EAS submission finished](https://expo.dev/accounts/jhou/projects/good-eats/submissions/f98365b2-6f35-4606-ab2c-4bed70db6609)).
- [x] Build Android versionCode 10 on this Mac and download the verified APK to `~/Downloads/good-eats-v10.apk` (same signing key as v8, so it installs as an update).
- [x] Upgrade Expo to Starter and upload the v10 APK to EAS for a shareable install link: https://expo.dev/accounts/jhou/projects/good-eats/builds/47b3f52b-9865-4ff5-8e7b-fd6ce5869747
- [x] Build the Google Play app bundle (versionCode 11, with the posting fix) on EAS ([build finished](https://expo.dev/accounts/jhou/projects/good-eats/builds/948c2724-0b48-4b7a-8096-a727b6720f7d)) and download the verified file to `~/Downloads/good-eats-play-v11.aab`.
- [x] Verify the hosted v10 APK and v11 AAB match the local files by SHA-256, both signatures verify, and both use the same signing certificate.
- [x] Verify live Apple Music search, selection, preview playback on vibrate, mute and background pause on an Android 14 emulator. [Download the signed v12 APK](https://expo.dev/accounts/jhou/projects/good-eats/builds/ef089518-4ee4-4534-9c46-bc737dd1080e); it upgrades v10 in place and matches `~/Downloads/good-eats-v12.apk` by SHA-256.

## Still to do

### End plans and mark who came (`claude/project-thread-vgtvzm`)

- [x] Apply `20261225044217_end_plans.sql` to production.
- [x] Publish the app update over the air.
- [ ] Apply `20261225060000_everyones_plus_ones.sql` to production, save it under the version `list_migrations` reports, then publish the app update that lets everyone add plus ones (JavaScript only).
- [ ] On a phone: end a plan, check off who came, type in a plus one with the keyboard up, edit it after, and see it from a second account.

### Store blockers (`claude/project-thread-1fcjpf`)

- [x] Apply `20261223184400_word_filter_bans_poll_plan_reports.sql` to production before shipping the update that goes with it, and redeploy `invite` (`--no-verify-jwt`).
- [ ] On a phone: share an invite and copy the link (both give the download page); try a blocked word in a caption, comment and display name; report a plan and a poll from a second account; remove a reported review and check its photo link stops working; ban and unban a test account.
- [ ] The age check needs new builds on both phones, and the first iPhone build with it may need an Apple sign-in to add the Declared Age Range capability. Expo SDK 58 ships Play Age Signals 0.0.4, which answers only in some regions; move to 0.0.6 when Expo does.
- [ ] Before submitting: in Supabase, Authentication → Sign In / Providers → Phone, turn on **Enable phone confirmations**. While it's off, the sign-up API gives anyone an account under any phone number without a code. The app already sends and checks codes, so it needs no change. Then sign in with a new number to check.
- [ ] On launch day: put the App Store and Google Play links in `get/index.html` and `get/android/index.html` in `hourzn/good-eats-policy`. The app needs no change.

### Review votes, tutorial and beta invites (`claude/project-thread-yol8xz`)

- [x] Apply `20261222235442_review_votes.sql`, `20261222235716_helpful_reviews_vibes_dishes_digests.sql` and `20261222235818_polls_plans_moderation.sql` to production in that order (MCP `apply_migration`), then save each under the version `list_migrations` reports.
- [ ] Check pg_cron is on (Database → Extensions); if it wasn't when the migration ran, enable it and run the two `cron.schedule` calls at the end of `20261222235716` by hand.
- [ ] Make yourself an app admin (if not already) to see the reports queue in Settings.
- [ ] On a phone: start a poll from a spot page, vote from a second account, close it, make it a plan, answer going/maybe/can't, invite more; tag vibes on a review and filter the map by one; add a dish to a plate and tap want to try from a friend's; open wrapped; check the reports queue.
- [ ] Redeploy `send-sms` and set the secret `SMS_ALLOWED_COUNTRY_CODES` (for example `1` for the US and Canada, `1,44` to add the UK) so bots can't run up the SMS bill by texting codes abroad. Also check the OTP rate limits. Leave CAPTCHA protection off until the app sends a CAPTCHA token, or phone sign-in may stop working.
- [ ] On a phone: vote on a review, switch, take it back, check the count on another screen; confirm your own review shows no thumbs; walk the tour in light and dark mode on a small phone (SE) and a Pro Max.

### Audit fixes and features, on top of the editorial redesign (`claude/project-thread-zc4upg`)

- [x] Apply `20261215010000_circle_requests_addressee_only.sql` to production (only the addressee can accept a foodie request).
- [x] Apply `20261215010100_circle_and_plate_controls.sql`, then `20261215010200_tags_mentions_activity.sql` (with RLS on `private.contact_lookups`).
- [ ] Check the four `20261210…` editorial-redesign migrations are applied (`select 1 from pg_proc where proname = 'locked_plate'`); if not, run them in order. They don't clash with the `20261215…` ones.
- [ ] Optional: create a Sentry project, set `EXPO_PUBLIC_SENTRY_DSN` (and `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` for source maps) as EAS environment variables, and turn on "Prevent storing of IP addresses" in the project.
- [ ] Build new iOS and Android binaries (new native modules: Sentry, expo-updates, expo-contacts, expo-network, expo-sharing, react-native-view-shot); after that, JavaScript-only fixes can ship with `npx eas update --channel production`.
- [ ] Merge the policy update on `hourzn/good-eats-policy` when this build ships (it adds tags, mentions, contact matching, Sentry and app updates).
- [ ] In Play Console's Data safety form, add contacts (hashed phone numbers, optional, not stored) and crash logs (Sentry, linked to the account id).
- [ ] On a phone, check: delete and edit a plate; remove a foodie and cancel a request; a push for a locked plate says "post to see"; post offline and watch it send when back online; the "n new plates" pill; tag a foodie and see the plate on their calendar; @mention someone; the activity inbox; find friends from contacts; the food map heat map; tag who you ate with from a plate's … menu.
- [x] Build a year-end "wrapped" from `lib/recap.ts` (`app/wrapped.tsx`, linked from the You tab).
- [x] Apply `20261223081856_request_reminders_and_reported_photos.sql` to production before shipping the update that goes with it.
- [ ] Saving photos needs new builds on both phones (`expo-media-library`), and builds made before it stop getting over-the-air updates published from `main`. On a phone: save a food photo and a selfie from the feed and from memories, find both in the gallery, and try it with photo access turned off.
- [ ] On a phone, check: open the app in airplane mode; leave it open past midnight; tap a nearby spot while posting, then rate it from the feed; find friends right after sign-up; the Circle tab count; the new request push; long spot, profile and list pages scroll smoothly.
- [x] Cap late plates: a plate logged for a day more than 7 days back no longer unlocks that day's foodie plates.

- [ ] Get testers onto iOS build 19 / Android v12 (16 / v8 and older still have the posting bug; Android v10 also predates the preview audio fix).
- [ ] On a phone, check the fix: leave the app in the background for over an hour, reopen it, and post a meal right away.
- [ ] On a phone, test profile links: tap a commenter, a reaction (with and without a selfie), a plate's author, and a feed comment name; each should close the plate and open their profile.
- [ ] On a phone, check "people you may know" on the Circle tab: mutual names show, **add** turns into "requested", and a brand-new account still sees suggestions.
- [ ] On a phone, test push alerts: switch each kind off and on and confirm the matching push stops and starts; comment or react from another foodie and tap the alert to open the plate.
- [ ] On a phone, test a missed meal: tap an empty calendar day, change the date and meal, post, and confirm it appears on that day (and that it says "added late").
- [ ] On a phone, test song mute: the speaker button on a post and the "song previews" switch in Settings.
- [ ] On an Android phone, check the explore map, location picker and place map in `good-eats-v10.apk`.
- [ ] On physical iOS and Android devices, verify posting with a location returns to a responsive feed and Android song search/playback works.
- [x] Publish the updated privacy and terms to `hourzn/good-eats-policy` (merged as PR 2).
- [ ] After Apple finishes processing build 19, test it in TestFlight and finish the App Store review submission.
- [ ] In Play Console, complete the user-generated-content and Data safety sections.
- [ ] Accept the Developer Program Policies, Play App Signing Terms, and US export-law declarations in Play Console.
- [ ] Set and verify the privacy-policy and terms URLs in both store listings.
- [ ] Upload `~/Downloads/good-eats-play-v11.aab` by hand in Play Console → Test and release → Internal testing (Google requires the first upload to be manual).
- [ ] To let `eas submit` upload later Android builds to Play, create a Google service account key with Play Console access and add it with `npx eas credentials -p android` → Google Service Account (EAS has none yet; never commit the key).
- [ ] Add Apple Sign in revocation secrets in Supabase if deletion should also unlink the user's Apple account.
