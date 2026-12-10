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

- [ ] Get testers onto iOS build 19 / Android v12 (16 / v8 and older still have the posting bug; Android v10 also predates the preview audio fix).
- [ ] On a phone, check the fix: leave the app in the background for over an hour, reopen it, and post a meal right away.
- [ ] On a phone, test profile links: tap a commenter, a reaction (with and without a selfie), a plate's author, and a feed comment name; each should close the plate and open their profile.
- [ ] On a phone, check "people you may know" on the Circle tab: mutual names show, **add** turns into "requested", and a brand-new account still sees suggestions.
- [ ] On a phone, test push alerts: switch each kind off and on and confirm the matching push stops and starts; comment or react from another foodie and tap the alert to open the plate.
- [ ] On a phone, test a missed meal: tap an empty calendar day, change the date and meal, post, and confirm it appears on that day (and that it says "added late").
- [ ] On a phone, test song mute: the speaker button on a post and the "song previews" switch in Settings.
- [ ] On an Android phone, check the explore map, location picker and place map in `good-eats-v10.apk`.
- [ ] On physical iOS and Android devices, verify posting with a location returns to a responsive feed and Android song search/playback works.
- [ ] Publish the updated privacy and terms HTML from `docs/` to `hourzn/good-eats-policy` (new notification settings, late plates, people you may know, and the corrected support links).
- [ ] After Apple finishes processing build 19, test it in TestFlight and finish the App Store review submission.
- [ ] In Play Console, complete the user-generated-content and Data safety sections.
- [ ] Accept the Developer Program Policies, Play App Signing Terms, and US export-law declarations in Play Console.
- [ ] Set and verify the privacy-policy and terms URLs in both store listings.
- [ ] Upload `~/Downloads/good-eats-play-v11.aab` by hand in Play Console → Test and release → Internal testing (Google requires the first upload to be manual).
- [ ] To let `eas submit` upload later Android builds to Play, create a Google service account key with Play Console access and add it with `npx eas credentials -p android` → Google Service Account (EAS has none yet; never commit the key).
- [ ] Add Apple Sign in revocation secrets in Supabase if deletion should also unlink the user's Apple account.
