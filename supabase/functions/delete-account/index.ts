// Deletes the signed-in user's account: their stored photos, then the auth user, which cascades
// to the profile and every row that belongs to it. Deployed with verify_jwt off; the caller's
// token is checked here with auth.getUser so it works with any JWT signing setup.
//
// Sign in with Apple users also get their Apple token revoked (App Store Guideline 5.1.1(v)) when
// the app sends a fresh authorization code and these function secrets are set:
//   APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY (the .p8 contents), APPLE_CLIENT_ID (optional,
//   defaults to the iOS bundle id).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { SignJWT, importPKCS8 } from 'npm:jose@5';

const BUCKETS = ['food-posts', 'post-reactions', 'avatars', 'review-photos'];
const FAILED = 'could not delete your account right now. try again in a bit.';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

async function revokeApple(code: string): Promise<boolean> {
  const teamId = Deno.env.get('APPLE_TEAM_ID');
  const keyId = Deno.env.get('APPLE_KEY_ID');
  const privateKey = Deno.env.get('APPLE_PRIVATE_KEY')?.replace(/\\n/g, '\n');
  const clientId = Deno.env.get('APPLE_CLIENT_ID') || 'com.hjosuh.goodeats';
  if (!teamId || !keyId || !privateKey) {
    console.warn('apple revoke skipped: APPLE_TEAM_ID, APPLE_KEY_ID or APPLE_PRIVATE_KEY not set');
    return false;
  }

  const clientSecret = await new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: keyId })
    .setIssuer(teamId)
    .setSubject(clientId)
    .setAudience('https://appleid.apple.com')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(await importPKCS8(privateKey, 'ES256'));

  const form = (fields: Record<string, string>) => ({
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...fields }),
  });

  const tokenRes = await fetch(
    'https://appleid.apple.com/auth/token',
    form({ grant_type: 'authorization_code', code })
  );
  const tokens = await tokenRes.json().catch(() => ({}));
  const token = tokens.refresh_token ?? tokens.access_token;
  if (!tokenRes.ok || !token) {
    console.warn('apple token exchange failed', tokenRes.status, tokens.error);
    return false;
  }

  const revokeRes = await fetch(
    'https://appleid.apple.com/auth/revoke',
    form({ token, token_type_hint: tokens.refresh_token ? 'refresh_token' : 'access_token' })
  );
  if (!revokeRes.ok) console.warn('apple revoke failed', revokeRes.status);
  return revokeRes.ok;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const jwt = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!jwt) return json({ error: 'sign in first' }, 401);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await admin.auth.getUser(jwt);
  const user = userData?.user;
  if (userError || !user) return json({ error: 'sign in first' }, 401);

  const body = await req.json().catch(() => ({}));
  const appleCode = typeof body?.apple_authorization_code === 'string' ? body.apple_authorization_code : null;

  let appleRevoked = false;
  if (appleCode) {
    try {
      appleRevoked = await revokeApple(appleCode);
    } catch (err) {
      console.warn('apple revoke error', err instanceof Error ? err.message : err);
    }
  }

  const { data: objects, error: listError } = await admin.rpc('account_storage_objects', { p_user: user.id });
  if (listError) {
    console.error('listing files failed', listError.message);
    return json({ error: FAILED }, 500);
  }
  for (const bucket of BUCKETS) {
    const paths = ((objects ?? []) as { bucket_id: string; name: string }[])
      .filter((o) => o.bucket_id === bucket)
      .map((o) => o.name);
    for (let i = 0; i < paths.length; i += 100) {
      const { error } = await admin.storage.from(bucket).remove(paths.slice(i, i + 100));
      if (error) {
        console.error('removing files failed', bucket, error.message);
        return json({ error: FAILED }, 500);
      }
    }
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
  if (deleteError) {
    console.error('deleting user failed', deleteError.message);
    return json({ error: FAILED }, 500);
  }

  return json({ deleted: true, apple_revoked: appleRevoked });
});
