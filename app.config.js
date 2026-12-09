// app.json holds the static settings; this file only adds what depends on the build environment.
//
// Android's in-app maps use OpenStreetMap tiles in a web view (components/MapWebView) and need no key. The
// optional GOOGLE_MAPS_ANDROID_API_KEY only bakes Google's SDK config into the build for react-native-maps.
const androidMapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;

module.exports = ({ config }) => ({
  ...config,
  plugins: [
    ...(config.plugins ?? []),
    ...(androidMapsKey ? [['react-native-maps', { androidGoogleMapsApiKey: androidMapsKey }]] : []),
  ],
  extra: { ...config.extra, hasGoogleMapsKey: Boolean(androidMapsKey) },
});
