// Deletes one of the signed-in user's plates: the row (which cascades to its comments, reactions and tags),
// then its photos and every reaction selfie left on it. Reaction selfies live in each reactor's own folder,
// which the plate owner can't delete with their own token, so this runs with the service role.
//
// Deployed with verify_jwt off, like delete-account; the caller's token is checked here with auth.getUser.
// The plate to delete must belong to the caller, or nothing happens.
import { createClient } from 'npm:@supabase/supabase-js@2';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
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
  const postId = typeof body?.post_id === 'string' && UUID.test(body.post_id) ? body.post_id.toLowerCase() : null;
  if (!postId) return json({ error: 'which plate?' }, 400);

  const { data: post, error: postError } = await admin
    .from('posts')
    .select('id, user_id, food_path, selfie_path')
    .eq('id', postId)
    .maybeSingle();
  if (postError) {
    console.error('loading plate failed', postError.message);
    return json({ error: 'could not delete this plate right now.' }, 500);
  }
  // Someone else's plate, or one that's already gone, looks the same.
  if (!post || post.user_id !== user.id) return json({ error: 'this plate isn\'t here anymore.' }, 404);

  const { data: reactions } = await admin
    .from('post_reactions')
    .select('photo_path')
    .eq('post_id', postId)
    .not('photo_path', 'is', null);

  const { error: deleteError } = await admin.from('posts').delete().eq('id', postId).eq('user_id', user.id);
  if (deleteError) {
    console.error('deleting plate failed', deleteError.message);
    return json({ error: 'could not delete this plate right now.' }, 500);
  }

  // The plate is gone either way; files that fail to delete are only logged.
  const photos = [post.food_path, post.selfie_path].filter((p): p is string => !!p);
  if (photos.length) {
    const { error } = await admin.storage.from('food-posts').remove(photos);
    if (error) console.warn('removing plate photos failed', error.message);
  }
  const selfies = (reactions ?? []).map((r) => r.photo_path as string).filter(Boolean);
  for (let i = 0; i < selfies.length; i += 100) {
    const { error } = await admin.storage.from('post-reactions').remove(selfies.slice(i, i + 100));
    if (error) console.warn('removing reaction selfies failed', error.message);
  }

  return json({ deleted: true });
});
