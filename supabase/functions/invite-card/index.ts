// The picture in an invite's link preview, drawn for whoever sent it: /functions/v1/invite-card?i=<code>. Public
// (verify_jwt off), because the phone drawing the preview isn't signed in to anything. It shows only what
// invite_from_code gives out: a username and their profile photo. Anything that goes wrong sends the plain picture.
import { initWasm, Resvg } from 'npm:@resvg/resvg-wasm@2.6.2';
import decodeWebp, { init as initWebp } from 'npm:@jsquash/webp@1.5.0/decode.js';
import { encodeBase64 } from 'jsr:@std/encoding@1/base64';
import { cardSvg, USERNAME, type Photo } from './card.ts';
import { png } from './png.ts';

// The drawing code and fonts, from our own site rather than a package host. The hashes are checked before use.
const PARTS = 'https://hourzn.github.io/good-eats-policy/get/card/';
const PLAIN = 'https://hourzn.github.io/good-eats-policy/get/invite.jpg';
const CODE = /^[0-9a-f]{12}$/;
const AVATAR = /^[0-9a-f-]{36}\/[0-9a-f-]{36}(-pop)?\.jpg$/;

const url = Deno.env.get('SUPABASE_URL')!;
const key = Deno.env.get('SUPABASE_ANON_KEY')!;

async function bytes(address: string): Promise<Uint8Array> {
  const response = await fetch(address, { signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error(`${response.status} for ${address}`);
  return new Uint8Array(await response.arrayBuffer());
}

async function part(name: string, sha256: string): Promise<Uint8Array> {
  const data = await bytes((Deno.env.get('INVITE_CARD_PARTS') ?? PARTS) + name);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data as BufferSource));
  if (Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('') !== sha256) throw new Error(`${name} is not the file expected`);
  return data;
}

async function load(): Promise<Uint8Array[]> {
  const [resvg, webp, ...fonts] = await Promise.all([
    part('resvg-2.6.2.wasm', '22bf6e9f9a100d972da0411a69c5ba504367fc1fa87b3b64e3f35e53926d2d70'),
    part('webp-dec-1.5.0.wasm', '30fb52fa2a80166d25ba7debf902218904ba1f05ccce9f959f722beff9e2f344'),
    part('newsreader-500.ttf', '64dadba9c887b4c871dfdc7d3146ae1e288cc26940baeacf9a313a30fd06e2d9'),
    part('dm-sans-700.ttf', '3764a2ce62fa95596c3315c1a0ca379e7cf827ed397c97fc036925b9b20b74dc'),
  ]);
  await Promise.all([
    initWasm(resvg as BufferSource),
    WebAssembly.compile(webp as BufferSource).then((module) => initWebp(module)),
  ]);
  return fonts;
}

// Loaded once per worker, and tried again if it didn't work.
let loading: Promise<Uint8Array[]> | null = null;
const ready = () => (loading ??= load().catch((err) => {
  loading = null;
  throw err;
}));

async function sender(code: string): Promise<{ username: string; avatar_url: string | null } | null> {
  const response = await fetch(`${url}/rest/v1/rpc/invite_from_code`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_code: code }),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`invite_from_code: ${response.status}`);
  const [row] = await response.json();
  return row && USERNAME.test(row.username) ? row : null;
}

/** Their photo, popped out when it is one. A photo that won't load leaves their initial. */
async function photo(path: string | null): Promise<Photo | null> {
  if (!path || !AVATAR.test(path)) return null;
  const file = (name: string) => bytes(`${url}/storage/v1/object/public/avatars/${name}`);
  if (path.endsWith('-pop.jpg')) {
    try {
      const { data, width, height } = await decodeWebp((await file(path.replace(/\.jpg$/, '.webp'))).buffer as ArrayBuffer);
      return { href: `data:image/png;base64,${encodeBase64(png(data, width, height))}`, pop: true };
    } catch (err) {
      console.error('pop-out:', err);
    }
  }
  try {
    return { href: `data:image/jpeg;base64,${encodeBase64(await file(path))}`, pop: false };
  } catch (err) {
    console.error('photo:', err);
    return null;
  }
}

const plain = () => new Response(null, { status: 302, headers: { Location: PLAIN, 'Cache-Control': 'no-store' } });

Deno.serve(async (req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response('method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const code = new URL(req.url).searchParams.get('i') ?? '';
  if (!CODE.test(code)) return plain();
  try {
    const [from, fonts] = await Promise.all([sender(code), ready()]);
    if (!from) return plain();
    const svg = cardSvg(from.username, await photo(from.avatar_url));
    const drawing = new Resvg(svg, { font: { fontBuffers: fonts, loadSystemFonts: false } });
    const image = drawing.render();
    const picture = image.asPng();
    image.free();
    drawing.free();
    return new Response(req.method === 'HEAD' ? null : (picture as BodyInit), {
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=600' },
    });
  } catch (err) {
    console.error(err);
    return plain();
  }
});
