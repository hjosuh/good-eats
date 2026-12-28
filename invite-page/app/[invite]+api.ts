import { DOWNLOAD_PAGE, invitePage, readInvite, readSender } from '../page';

const supabase = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

const away = (location: string) => new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': 'no-store' } });

export async function GET(request: Request, { invite: path }: { invite: string }) {
  const invite = readInvite(path);
  if (!invite) return away(DOWNLOAD_PAGE);
  try {
    const response = await fetch(`${supabase}/rest/v1/rpc/invite_from_code`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_code: invite.code }),
    });
    if (!response.ok) throw new Error(`invite_from_code: ${response.status}`);
    const sender = readSender((await response.json())[0]);
    // A link whose sender is gone still gets people to the app.
    if (!sender) return away(DOWNLOAD_PAGE);
    const host = request.headers.get('x-forwarded-host');
    const site = host && /^[a-z0-9.-]+$/i.test(host) ? `https://${host}` : new URL(request.url).origin;
    return new Response(invitePage(sender, invite.code, site, supabase), {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'private, max-age=60',
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    console.error(err);
    return away(`${DOWNLOAD_PAGE}#${invite.username}`);
  }
}
