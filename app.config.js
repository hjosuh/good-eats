// app.json holds the static settings; this file only adds what depends on the build environment.
//
// Android's in-app maps use OpenStreetMap tiles in a web view (components/MapWebView) and need no key. The
// optional GOOGLE_MAPS_ANDROID_API_KEY only bakes Google's SDK config into the build for react-native-maps.
//
// Crash reporting (lib/monitoring.ts) turns on when EXPO_PUBLIC_SENTRY_DSN is set. Source maps are uploaded
// during the build only when SENTRY_AUTH_TOKEN, SENTRY_ORG and SENTRY_PROJECT are set too; without them the
// Sentry build step is left out entirely, so builds never fail for want of a Sentry account.
const androidMapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
const sentryUpload =
  process.env.SENTRY_AUTH_TOKEN && process.env.SENTRY_ORG && process.env.SENTRY_PROJECT
    ? [
        [
          '@sentry/react-native/expo',
          {
            url: process.env.SENTRY_URL || 'https://sentry.io/',
            organization: process.env.SENTRY_ORG,
            project: process.env.SENTRY_PROJECT,
          },
        ],
      ]
    : [];

module.exports = ({ config }) => ({
  ...config,
  plugins: [
    ...(config.plugins ?? []),
    ...(androidMapsKey ? [['react-native-maps', { androidGoogleMapsApiKey: androidMapsKey }]] : []),
    ...sentryUpload,
  ],
  extra: { ...config.extra, hasGoogleMapsKey: Boolean(androidMapsKey) },
});
