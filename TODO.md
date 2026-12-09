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

## Still to do

- [ ] Check EAS and App Store Connect to confirm the iOS upload completed, then finish the App Store submission.
- [ ] In Play Console, complete the user-generated-content and Data safety sections.
- [ ] Accept the Developer Program Policies, Play App Signing Terms, and US export-law declarations in Play Console.
- [ ] Set and verify the privacy-policy and terms URLs in both store listings.
- [ ] Build and upload an Android production app bundle (AAB) for Google Play.
- [ ] Add Apple Sign in revocation secrets in Supabase if deletion should also unlink the user's Apple account.
