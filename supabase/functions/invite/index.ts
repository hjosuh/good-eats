// Invite links from older versions of the app (deployed with verify_jwt off). Newer versions share a link directly, so
// this only has to send anyone who still taps an old link to the download page: Android phones into the app when it's installed, and
// everyone else to the page. The page holds the store and beta links, so this never needs to change with them.
const GET_APP = 'https://hourzn.github.io/good-eats-policy/get/';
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

  let location = GET_APP;
  if (username && /android/i.test(agent) && !CRAWLER.test(agent)) {
    location =
      `intent://invite/${username}#Intent;scheme=goodeats;package=${ANDROID_PACKAGE};` +
      `S.browser_fallback_url=${encodeURIComponent(GET_APP)};end`;
  }

  return new Response(null, {
    status: 302,
    headers: { Location: location, 'Cache-Control': 'no-store' },
  });
});
