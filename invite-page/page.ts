// The page behind an invite link. Messages draws the link's preview from the tags at the top (it reads them without
// running scripts), so the picture, the words and the link arrive as one bubble. Opened, it shows the same card for
// real, with a button to the right store.
export const DOWNLOAD_PAGE = 'https://hourzn.github.io/good-eats-policy/get/';
const APP_STORE = 'https://apps.apple.com/app/id6843276422';
const AVATAR = /^[0-9a-f-]{36}\/[0-9a-f-]{36}(-pop)?\.jpg$/;
const USERNAME = /^[a-z0-9_]{3,24}$/;
const INVITE = /^@?([a-z0-9_]{3,24})-([0-9a-f]{12})$/i;

export type Sender = { username: string; avatar_url: string | null };

/** The two halves of `<username>-<code>`, or null when it isn't an invite. */
export function readInvite(path: string): { username: string; code: string } | null {
  const match = INVITE.exec(path);
  return match ? { username: match[1].toLowerCase(), code: match[2].toLowerCase() } : null;
}

/** Everything that goes into the page is checked here, so nothing in it needs escaping. */
export function readSender(row: unknown): Sender | null {
  const { username, avatar_url } = (row ?? {}) as Partial<Sender>;
  if (typeof username !== 'string' || !USERNAME.test(username)) return null;
  return { username, avatar_url: typeof avatar_url === 'string' && AVATAR.test(avatar_url) ? avatar_url : null };
}

export function invitePage({ username, avatar_url }: Sender, code: string, site: string, supabase: string): string {
  // The photo's name in the picture's address, so a new profile photo isn't hidden by an old saved picture.
  const picture = `${supabase}/functions/v1/invite-card?i=${code}&amp;p=${avatar_url?.slice(37, 45) ?? 'none'}`;
  const pop = avatar_url?.endsWith('-pop.jpg');
  const photo = avatar_url && `${supabase}/storage/v1/object/public/avatars/${pop ? avatar_url.replace(/\.jpg$/, '.webp') : avatar_url}`;
  const face = photo
    ? `<img class="face${pop ? ' pop' : ''}" src="${photo}" alt="">`
    : `<div class="face none">${username[0]}</div>`;
  const title = `${username} invited you`;
  const about = 'see what your friends are eating, right now.';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#0e6f62">
<title>${title}</title>
<meta name="description" content="${about}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${about}">
<meta property="og:site_name" content="good eats">
<meta property="og:type" content="website">
<meta property="og:image" content="${picture}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1080">
<meta property="og:image:height" content="1260">
<meta property="og:image:alt" content="${username} saved you a seat on good eats">
<meta name="twitter:card" content="summary_large_image">
<link rel="apple-touch-icon" href="${site}/icon.png">
<link rel="icon" type="image/png" href="${site}/favicon.png">
<style>
@font-face{font-family:"DM Sans";src:url(/fonts/DMSans_600SemiBold.woff2) format("woff2");font-weight:600;font-display:swap}
@font-face{font-family:Newsreader;src:url(/fonts/Newsreader_500Medium.woff2) format("woff2");font-weight:500;font-display:swap}
*{box-sizing:border-box}
html{background:#07332e;-webkit-text-size-adjust:100%}
body{margin:0;min-height:100vh;min-height:100svh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;padding:max(28px,env(safe-area-inset-top)) 24px max(24px,env(safe-area-inset-bottom));background:radial-gradient(circle at 50% 36%,rgba(95,214,191,.5) 0,rgba(95,214,191,0) 340px),linear-gradient(#0e6f62,#0a4a42 55%,#07332e);color:#f8f4ea;font:600 16px/1.45 "DM Sans",system-ui,sans-serif;text-align:center}
.mark{font:500 24px/1 Newsreader,Georgia,serif;letter-spacing:-.02em}.mark span{color:#e9c987}
.who{display:flex;flex-direction:column;align-items:center}
.face{display:block;width:min(240px,62vw);aspect-ratio:1;border-radius:50%;object-fit:cover}
.pop{aspect-ratio:1/1.22;border-radius:0}
.none{display:grid;place-items:center;background:#0b5f54;color:#e9c987;font:500 120px/1 Newsreader,Georgia,serif}
.name{max-width:100%;margin:-26px 0 0;padding:10px 24px 12px;border-radius:26px;background:#fff;color:#10201d;font:500 clamp(22px,9vw,42px)/1.1 Newsreader,Georgia,serif;overflow-wrap:anywhere}
.long{font-size:clamp(18px,6vw,28px)}
.seat{margin:0;font-size:22px}
.about,.note{max-width:22em;margin:0;justify-self:center;color:rgba(248,244,234,.78);font-size:15px}
.go{width:100%;max-width:380px;display:grid;gap:12px}
a{color:#f3dca6;text-underline-offset:.2em}
.button{display:block;padding:17px 20px;border-radius:999px;background:linear-gradient(#f6dfa9,#e3bd73);color:#10201d;font-size:18px;text-decoration:none}
a:focus-visible{outline:3px solid #fff;outline-offset:3px}
.ios .droid-only,.droid .ios-only{display:none}
footer{display:flex;gap:18px;font-size:13px}footer a{color:rgba(248,244,234,.7)}
</style>
</head>
<body>
<div class="mark">good eats<span>.</span></div>
<main class="who">
${face}
<h1 class="name${username.length > 12 ? ' long' : ''}">${username}</h1>
</main>
<p class="seat">saved you a seat</p>
<p class="about">${about}</p>
<div class="go">
<a class="button get ios-only" href="${APP_STORE}">take your seat</a>
<a class="button get droid-only" href="${DOWNLOAD_PAGE}android/#${username}"><span class="phone">take your seat</span></a>
<p class="note ios-only">free on the App Store. your invite comes with you: tap paste when you sign up and they’re added.</p>
<p class="note droid-only">downloads the Android app. your invite comes with you, so they’re added when you sign up.</p>
<a href="goodeats://invite/${username}">already have it? add @${username}</a>
</div>
<footer><a href="https://hourzn.github.io/good-eats-policy/">privacy</a><a href="https://hourzn.github.io/good-eats-policy/terms/">terms</a></footer>
<script>
// Phones only see their own button. Computers see both.
var ua=navigator.userAgent,root=document.documentElement;
if(/android/i.test(ua))root.className='droid';
else if(/iphone|ipad|ipod/i.test(ua))root.className='ios';
else{document.querySelector('.get.ios-only').textContent='get it for iPhone';document.querySelector('.phone').textContent='get it for Android'}
// Tapping a store button also copies the invite, so the app can find who sent it after the install. Copied the old way
// first, because that finishes before the tap moves on.
var invite='${DOWNLOAD_PAGE}#${username}';
function keep(){
  var done=false;
  try{
    var box=document.createElement('textarea');
    box.value=invite;box.setAttribute('readonly','');
    box.style.cssText='position:fixed;top:0;left:0;opacity:0;font-size:16px';
    document.body.appendChild(box);box.select();box.setSelectionRange(0,invite.length);
    done=document.execCommand('copy');document.body.removeChild(box);
  }catch(e){}
  if(!done)try{navigator.clipboard.writeText(invite).catch(function(){})}catch(e){}
}
document.querySelectorAll('.get').forEach(function(link){link.addEventListener('click',keep)});
</script>
</body>
</html>`;
}
