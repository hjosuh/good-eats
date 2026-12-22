// Public invite link (deployed with verify_jwt off). Supabase serves function HTML as plain text,
// so instead of a landing page this redirects: into Good Eats on iPhone and Android, and to the
// TestFlight beta everywhere else (desktops and link-preview crawlers) until the App Store listing is live.
const USERNAME = /^[a-z0-9_]{3,24}$/;
const APP_STORE = 'https://testflight.apple.com/join/CtNGVHmZ';
const PLAY_STORE = 'https://play.google.com/store/apps/details?id=com.hjosuh.goodeats';
const ANDROID_PACKAGE = 'com.hjosuh.goodeats';
const CRAWLER = /bot|crawler|spider|facebookexternalhit|preview/i;

Deno.serve((req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response('method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }

  const raw = (new URL(req.url).searchParams.get('u') ?? '').trim().toLowerCase().replace(/^@/, '');
  const username = USERNAME.test(raw) ? raw : null;
  const agent = req.headers.get('user-agent') ?? '';

  let location = APP_STORE;
  if (username && !CRAWLER.test(agent)) {
    if (/android/i.test(agent)) {
      location =
        `intent://invite/${username}#Intent;scheme=goodeats;package=${ANDROID_PACKAGE};` +
        `S.browser_fallback_url=${encodeURIComponent(PLAY_STORE)};end`;
    } else if (/iphone|ipad|ipod/i.test(agent)) {
      location = `goodeats://invite/${username}`;
    }
  }

  return new Response(null, {
    status: 302,
    headers: { Location: location, 'Cache-Control': 'no-store' },
  });
});
