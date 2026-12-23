// Invite links from older versions of the app (deployed with verify_jwt off). Newer versions share the link to get the
// app directly, so this only has to send anyone who still taps an old one to it: iPhones, desktops and link-preview
// crawlers to IPHONE, Android phones into the app when it's installed, else to ANDROID.
// Keep these in step with GET_APP in lib/invite.ts when the store listings go live.
const IPHONE = 'https://testflight.apple.com/join/CtNGVHmZ';
const ANDROID = 'https://play.google.com/store/apps/details?id=com.hjosuh.goodeats';
const USERNAME = /^[a-z0-9_]{3,24}$/;
const ANDROID_PACKAGE = 'com.hjosuh.goodeats';
const CRAWLER = /bot|crawler|spider|facebookexternalhit|preview/i;

Deno.serve((req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response('method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }

  const raw = (new URL(req.url).searchParams.get('u') ?? '').trim().toLowerCase().replace(/^@/, '');
  const username = USERNAME.test(raw) ? raw : null;
  const agent = req.headers.get('user-agent') ?? '';

  let location = IPHONE;
  if (username && /android/i.test(agent) && !CRAWLER.test(agent)) {
    location =
      `intent://invite/${username}#Intent;scheme=goodeats;package=${ANDROID_PACKAGE};` +
      `S.browser_fallback_url=${encodeURIComponent(ANDROID)};end`;
  }

  return new Response(null, {
    status: 302,
    headers: { Location: location, 'Cache-Control': 'no-store' },
  });
});
