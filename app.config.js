// app.json holds the static settings; this file only adds what depends on the build environment.
//
// The Android build needs a Google Maps key for the in-app map. Set GOOGLE_MAPS_ANDROID_API_KEY in the EAS
// environment (or a local .env) and restrict the key in Google Cloud to this app's package name and signing
// certificate. Without it the app still works: location screens fall back to search and "Open in Maps".
const androidMapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;

module.exports = ({ config }) => ({
  ...config,
  plugins: [
    ...(config.plugins ?? []),
    ...(androidMapsKey ? [['react-native-maps', { androidGoogleMapsApiKey: androidMapsKey }]] : []),
  ],
  extra: { ...config.extra, hasGoogleMapsKey: Boolean(androidMapsKey) },
});
