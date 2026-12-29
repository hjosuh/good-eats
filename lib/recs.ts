import * as Crypto from 'expo-crypto';
import type { PinnedPlace, Point } from '@/lib/places';
import { signPaths } from '@/lib/photos';
import type { Box } from '@/lib/scores';
import { supabase } from '@/lib/supabase';
import { uploadJpeg, type Shot } from '@/lib/upload';

export type MiniProfile = {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
};

export type PlaceBase = {
  id: string;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  cuisine: string | null;
  price: number | null;
};

export type PlaceStats = {
  avg_score: number | null;
  rating_count: number;
  circle_score: number | null;
  circle_count: number;
  my_score: number | null;
  want: boolean;
  late_night: boolean;
};

/** A spot with whatever scores the screen asked for. */
export type ScoredPlace = PlaceBase &
  Partial<PlaceStats> & {
    heat?: number;
    km?: number | null;
    /** How many good eats reviews it has, where the screen asked for them. */
    review_count?: number;
    foodies?: (MiniProfile & { score: number })[];
  };

export type Review = {
  id: string;
  user_id: string;
  body: string;
  photos: string[];
  dishes: string[];
  vibes?: string[];
  price: number | null;
  cuisine: string | null;
  created_at: string;
  updated_at: string;
  score: number;
  mine: boolean;
  foodie: boolean;
  ups?: number;
  downs?: number;
  profile: Omit<MiniProfile, 'id'>;
};

export type PlaceDetail = {
  place: PlaceBase & { source_id: string; vibes?: string[] };
  stats: PlaceStats & { place_id: string };
  my_history: { score: number; rated_at: string }[];
  my_visits: {
    id: string;
    food_path: string;
    eaten_on: string;
    created_at: string;
  }[];
  visit_count: number;
  plate_count: number;
  foodies: (MiniProfile & { score: number })[];
  want_foodies: MiniProfile[];
  dishes: { name: string; count: number }[];
  reviews: Review[];
};

export type ListVisibility = 'private' | 'foodies' | 'public';

export type PlaceList = {
  id: string;
  owner_id: string;
  kind: 'want' | 'custom';
  title: string;
  description: string | null;
  emoji: string | null;
  visibility: ListVisibility;
  featured: boolean;
  featured_rank: number | null;
  updated_at: string;
  item_count?: number;
  /** The photo picked for this list, if any. */
  photo_path?: string | null;
  /** What to show on the list's card: its own photo, else the latest review photo from its spots. */
  cover_photo?: string | null;
  has_place?: boolean;
  /** Whether you may take the spot asked about off this list. */
  can_remove?: boolean;
  is_member?: boolean;
  owner?: MiniProfile | null;
};

export type ListItem = {
  list_id: string;
  place_id: string;
  note: string | null;
  added_by: string;
  /** Null when their profile is hidden from you. */
  adder?: MiniProfile | null;
  created_at: string;
  place: PlaceBase;
};

export type PlaceRec = {
  id: string;
  sender_id: string;
  place_id: string;
  note: string | null;
  seen_at: string | null;
  created_at: string;
  place: PlaceBase | null;
  sender: Omit<MiniProfile, 'id'> | null;
};

export type TasteMatch = {
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  match: number;
  overlap: number;
};

export type RecentReview = {
  id: string;
  place_id: string;
  place_name: string;
  place_address: string | null;
  body: string;
  photos: string[];
  dishes: string[];
  score: number;
  created_at: string;
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  foodie: boolean;
};

export type Rated = {
  place_id: string;
  score: number;
  updated_at: string;
  place: PlaceBase;
};

export type ExploreFilters = {
  cuisine?: string | null;
  price?: number | null;
  circle?: boolean;
  lateNight?: boolean;
  want?: boolean;
  /** Only spots someone reviewed on good eats. */
  reviewed?: boolean;
  /** One of lib/vibes' values. */
  vibe?: string | null;
};

const PROFILE_COLUMNS = 'id, username, display_name, avatar_url';

function fail(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

/** Turns a picked map venue into a tracked spot; places without a map id (OpenStreetMap or Apple Maps) can't be rated. */
export async function ensurePlace(
  place: Pick<PinnedPlace, 'name' | 'address' | 'lat' | 'lng' | 'ref' | 'cuisines' | 'category'>
) {
  if (!place.ref) throw new Error('only named spots can be rated');
  const { data, error } = await supabase.rpc('upsert_place', {
    p_source_id: place.ref,
    p_name: place.name,
    p_lat: place.lat,
    p_lng: place.lng,
    p_address: place.address,
    p_cuisines: place.cuisines ?? null,
    p_category: place.category ?? null,
  });
  fail(error);
  return data as string;
}

export async function scoresByRef(refs: string[]) {
  const out = new Map<string, PlaceStats & { place_id: string }>();
  if (!refs.length) return out;
  const { data, error } = await supabase.rpc('place_scores_by_ref', {
    p_refs: refs,
  });
  fail(error);
  for (const row of (data ?? []) as (PlaceStats & {
    ref: string;
    place_id: string;
  })[])
    out.set(row.ref, row);
  return out;
}

export async function placeScores(ids: string[]) {
  const out = new Map<string, PlaceStats>();
  if (!ids.length) return out;
  const { data, error } = await supabase.rpc('place_scores', { p_ids: ids });
  fail(error);
  for (const row of (data ?? []) as (PlaceStats & { place_id: string })[]) out.set(row.place_id, row);
  return out;
}

export async function placeDetail(id: string) {
  const { data, error } = await supabase.rpc('place_detail', { p_place: id });
  fail(error);
  return (data ?? null) as PlaceDetail | null;
}

export async function ratePlace(userId: string, placeId: string, score: number) {
  const { error } = await supabase
    .from('place_ratings')
    .upsert({ user_id: userId, place_id: placeId, score }, { onConflict: 'user_id,place_id' });
  fail(error);
}

export type UnratedSpot = { postId: string; placeId: string; name: string };

/** The spot of your newest plate from the last few days that you haven't rated, leaving out plates in `skipped`. */
export async function spotToRate(userId: string, days: number, skipped: string[]): Promise<UnratedSpot | null> {
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  const { data, error } = await supabase
    .from('posts')
    .select('id, place_id, place:places(name)')
    .eq('user_id', userId)
    .not('place_id', 'is', null)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(10);
  fail(error);
  // Newest first, so skipping a plate also covers earlier visits to the same spot, but not a later one.
  const passed = new Set<string>();
  const plates = ((data ?? []) as unknown as { id: string; place_id: string; place: { name: string } | null }[]).filter(
    (p) => {
      if (skipped.includes(p.id)) passed.add(p.place_id);
      return !!p.place && !passed.has(p.place_id);
    }
  );
  if (!plates.length) return null;
  const { data: rated, error: ratedError } = await supabase
    .from('place_ratings')
    .select('place_id')
    .eq('user_id', userId)
    .in(
      'place_id',
      plates.map((p) => p.place_id)
    );
  fail(ratedError);
  const done = new Set((rated ?? []).map((r) => r.place_id as string));
  const next = plates.find((p) => !done.has(p.place_id));
  return next?.place ? { postId: next.id, placeId: next.place_id, name: next.place.name } : null;
}

/** Removes a rating, and the review written with it, including its photo files. */
export async function unratePlace(userId: string, placeId: string) {
  const { data: review } = await supabase
    .from('place_reviews')
    .select('photos')
    .eq('user_id', userId)
    .eq('place_id', placeId)
    .maybeSingle();
  const { error } = await supabase.from('place_ratings').delete().eq('user_id', userId).eq('place_id', placeId);
  fail(error);
  discardReviewPhotos((review?.photos as string[] | undefined) ?? []).catch(() => {});
}

export async function setWant(placeId: string, want: boolean) {
  const { error } = await supabase.rpc('set_want', {
    p_place: placeId,
    p_want: want,
  });
  fail(error);
}

export async function saveReview(input: {
  placeId: string;
  score: number;
  body: string;
  photos: string[];
  dishes: string[];
  price: number | null;
  cuisine: string | null;
  vibes?: string[];
}) {
  const { data, error } = await supabase.rpc('save_review', {
    p_place: input.placeId,
    p_score: input.score,
    p_body: input.body,
    p_photos: input.photos,
    p_dishes: input.dishes,
    p_price: input.price,
    p_cuisine: input.cuisine,
  });
  fail(error);
  const id = data as string;
  // Vibes live beside the review; save_review predates them, so they're set right after.
  if (input.vibes && id) {
    const { error: vibesError } = await supabase.from('place_reviews').update({ vibes: input.vibes }).eq('id', id);
    fail(vibesError);
  }
  return id;
}

export async function deleteReview(id: string) {
  const { error } = await supabase.from('place_reviews').delete().eq('id', id);
  fail(error);
}

export function reviewPhotoUrl(path: string) {
  return supabase.storage.from('review-photos').getPublicUrl(path).data.publicUrl;
}

function reviewPhotoPath(userId: string) {
  return `${userId}/${Crypto.randomUUID()}.jpg`;
}

/** Lists keep their photo here too: same public bucket, same folder per person. */
export function uploadReviewPhoto(userId: string, shot: Shot) {
  return uploadJpeg(reviewPhotoPath(userId), shot, 'review-photos');
}

/** Reuses one of your own plate photos in a review: a server-side copy, else a fresh upload of the same picture. */
export async function copyPlatePhoto(userId: string, foodPath: string) {
  const path = reviewPhotoPath(userId);
  const { error } = await supabase.storage
    .from('food-posts')
    .copy(foodPath, path, { destinationBucket: 'review-photos' });
  if (!error) return path;
  const url = (await signPaths([foodPath])).get(foodPath);
  if (!url) throw new Error('could not load that plate.');
  return uploadJpeg(path, { uri: url }, 'review-photos');
}

/** Removes photos that were uploaded for a review that was never saved. */
export async function discardReviewPhotos(paths: string[]) {
  if (paths.length) await supabase.storage.from('review-photos').remove(paths);
}

/** How many reviews each spot in an area has, leaving out reviews hidden from you (row-level security does that). */
async function reviewCounts(box: Box) {
  const inBox = supabase
    .from('place_reviews')
    .select('place_id, place:places!inner(id)')
    .gte('place.lat', box.south)
    .lte('place.lat', box.north);
  // Boxes that cross the antimeridian have east < west.
  const { data, error } = await (box.west <= box.east
    ? inBox.gte('place.lng', box.west).lte('place.lng', box.east)
    : inBox.or(`lng.gte.${box.west},lng.lte.${box.east}`, { referencedTable: 'place' })
  )
    .order('created_at', { ascending: false })
    .limit(1000);
  fail(error);
  const counts = new Map<string, number>();
  for (const { place_id } of (data ?? []) as { place_id: string }[])
    counts.set(place_id, (counts.get(place_id) ?? 0) + 1);
  return counts;
}

/** Rated and saved spots in an area. Without the "has reviews" filter, failing to count reviews only hides the counts. */
export async function explorePlaces(box: Box, filters: ExploreFilters) {
  const [places, counts] = await Promise.all([
    // Reviewed spots are picked out of what comes back, so ask for as many as the server gives.
    placesIn(box, filters, filters.reviewed ? 300 : 150),
    reviewCounts(box).catch((error) => {
      if (filters.reviewed) throw error;
      return null;
    }),
  ]);
  if (!counts) return places;
  const counted = places.map((place) => ({ ...place, review_count: counts.get(place.id) ?? 0 }));
  return filters.reviewed ? counted.filter((place) => place.review_count > 0) : counted;
}

async function placesIn(box: Box, filters: ExploreFilters, limit: number) {
  const { data, error } = await supabase.rpc('explore_places', {
    p_south: box.south,
    p_west: box.west,
    p_north: box.north,
    p_east: box.east,
    p_cuisine: filters.cuisine ?? null,
    p_price: filters.price ?? null,
    p_circle: !!filters.circle,
    p_late_night: !!filters.lateNight,
    p_want: !!filters.want,
    p_limit: limit,
    ...(filters.vibe ? { p_vibe: filters.vibe } : null),
  });
  fail(error);
  return (data ?? []) as ScoredPlace[];
}

export async function trendingPlaces(near: Point | null, limit = 10) {
  const { data, error } = await supabase.rpc('trending_places', {
    p_lat: near?.lat ?? null,
    p_lng: near?.lng ?? null,
    p_limit: limit,
  });
  fail(error);
  return (data ?? []) as ScoredPlace[];
}

export async function circleFavorites(limit = 10) {
  const { data, error } = await supabase.rpc('circle_favorites', {
    p_limit: limit,
  });
  fail(error);
  return (data ?? []) as ScoredPlace[];
}

export async function tasteMatches() {
  const { data, error } = await supabase.rpc('my_taste_matches');
  fail(error);
  return (data ?? []) as TasteMatch[];
}

export async function recentReviews(limit = 10) {
  const { data, error } = await supabase.rpc('recent_reviews', {
    p_limit: limit,
  });
  fail(error);
  return (data ?? []) as RecentReview[];
}

export async function browseLists(
  scope: 'mine' | 'featured' | 'foodies' | 'user',
  opts: { place?: string; owner?: string } = {}
) {
  const { data, error } = await supabase.rpc('browse_lists', {
    p_scope: scope,
    p_place: opts.place ?? null,
    p_owner: opts.owner ?? null,
  });
  fail(error);
  return (data ?? []) as PlaceList[];
}

/** Your want-to-try list, created the first time it's needed. */
export async function myWantList() {
  const { data, error } = await supabase.rpc('my_want_list');
  fail(error);
  return data as string;
}

export async function loadList(id: string) {
  const { data, error } = await supabase
    .from('place_lists')
    .select(`*, owner:profiles!place_lists_owner_id_fkey(${PROFILE_COLUMNS})`)
    .eq('id', id)
    .maybeSingle();
  fail(error);
  return (data ?? null) as PlaceList | null;
}

export async function listItems(id: string) {
  const { data, error } = await supabase
    .from('place_list_items')
    .select(`*, place:places(*), adder:profiles!place_list_items_added_by_fkey(${PROFILE_COLUMNS})`)
    .eq('list_id', id)
    .order('created_at', { ascending: false });
  fail(error);
  return (data ?? []) as ListItem[];
}

export async function listMembers(id: string) {
  const { data, error } = await supabase
    .from('place_list_members')
    .select(`user_id, profile:profiles!place_list_members_user_id_fkey(${PROFILE_COLUMNS})`)
    .eq('list_id', id);
  fail(error);
  return (
    (data ?? []) as unknown as {
      user_id: string;
      profile: MiniProfile | null;
    }[]
  )
    .map((row) => row.profile)
    .filter((p): p is MiniProfile => !!p);
}

export async function createList(input: {
  title: string;
  emoji: string | null;
  description: string | null;
  visibility: ListVisibility;
  photo_path?: string | null;
}) {
  const { data, error } = await supabase.from('place_lists').insert(input).select('*').single();
  fail(error);
  return data as PlaceList;
}

export async function updateList(
  id: string,
  patch: Partial<Pick<PlaceList, 'title' | 'emoji' | 'description' | 'visibility' | 'photo_path'>>
) {
  const { error } = await supabase.from('place_lists').update(patch).eq('id', id);
  fail(error);
}

/** Deletes a list, then its photo file. */
export async function deleteList(id: string, photo?: string | null) {
  const { error } = await supabase.from('place_lists').delete().eq('id', id);
  fail(error);
  if (photo) discardReviewPhotos([photo]).catch(() => {});
}

export async function addToList(listId: string, placeId: string, userId: string) {
  const { error } = await supabase
    .from('place_list_items')
    .upsert(
      { list_id: listId, place_id: placeId, added_by: userId },
      { onConflict: 'list_id,place_id', ignoreDuplicates: true }
    );
  fail(error);
}

export async function removeFromList(listId: string, placeId: string) {
  const { error } = await supabase.from('place_list_items').delete().eq('list_id', listId).eq('place_id', placeId);
  fail(error);
}

export async function addMember(listId: string, userId: string) {
  const { error } = await supabase.from('place_list_members').insert({ list_id: listId, user_id: userId });
  fail(error);
}

export async function removeMember(listId: string, userId: string) {
  const { error } = await supabase.from('place_list_members').delete().eq('list_id', listId).eq('user_id', userId);
  fail(error);
}

export async function featureList(id: string, featured: boolean, rank: number | null = null) {
  const { error } = await supabase.rpc('feature_list', {
    p_list: id,
    p_featured: featured,
    p_rank: rank,
  });
  fail(error);
}

export async function isAppAdmin() {
  const { data, error } = await supabase.rpc('is_app_admin');
  if (error) return false;
  return data === true;
}

/** Every spot someone has rated, best first. */
export async function ratedPlaces(userId: string) {
  const { data, error } = await supabase
    .from('place_ratings')
    .select('place_id, score, updated_at, place:places(*)')
    .eq('user_id', userId)
    .order('score', { ascending: false })
    .order('updated_at', { ascending: false });
  fail(error);
  return ((data ?? []) as unknown as Rated[]).filter((row) => !!row.place);
}

export async function recsInbox(userId: string) {
  const { data, error } = await supabase
    .from('place_recs')
    .select(`*, place:places(*), sender:profiles!place_recs_sender_id_fkey(username, display_name, avatar_url)`)
    .eq('recipient_id', userId)
    .order('created_at', { ascending: false })
    .limit(30);
  fail(error);
  return (data ?? []) as PlaceRec[];
}

export async function markRecsSeen() {
  await supabase.rpc('mark_recs_seen');
}

export async function dismissRec(id: string) {
  const { error } = await supabase.from('place_recs').delete().eq('id', id);
  fail(error);
}

export async function sendRec(placeId: string, recipients: string[], note: string) {
  const { data, error } = await supabase.rpc('send_place_rec', {
    p_place: placeId,
    p_recipients: recipients,
    p_note: note.trim() || null,
  });
  fail(error);
  return (data ?? 0) as number;
}

export async function myFoodies(userId: string) {
  const { data, error } = await supabase
    .from('friendships')
    .select(
      `requester_id, addressee_id, requester:profiles!friendships_requester_id_fkey(${PROFILE_COLUMNS}), addressee:profiles!friendships_addressee_id_fkey(${PROFILE_COLUMNS})`
    )
    .eq('status', 'accepted')
    .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`);
  fail(error);
  type Row = {
    requester_id: string;
    requester: MiniProfile | null;
    addressee: MiniProfile | null;
  };
  return ((data ?? []) as unknown as Row[])
    .map((row) => (row.requester_id === userId ? row.addressee : row.requester))
    .filter((p): p is MiniProfile => !!p)
    .sort((a, b) => (a.display_name || a.username).localeCompare(b.display_name || b.username));
}

export async function loadProfile(id: string) {
  const { data, error } = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', id).maybeSingle();
  fail(error);
  return (data ?? null) as MiniProfile | null;
}

export async function areFoodies(me: string, other: string) {
  const { count } = await supabase
    .from('friendships')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'accepted')
    .or(`and(requester_id.eq.${me},addressee_id.eq.${other}),and(requester_id.eq.${other},addressee_id.eq.${me})`);
  return (count ?? 0) > 0;
}

export type FoodieLink = { state: 'none' } | { state: 'foodies' | 'sent' | 'incoming'; id: string };

/** Where you stand with someone: foodies, a request either way, or nothing yet. */
export async function foodieLink(me: string, other: string): Promise<FoodieLink> {
  const { data, error } = await supabase
    .from('friendships')
    .select('id, requester_id, status')
    .or(`and(requester_id.eq.${me},addressee_id.eq.${other}),and(requester_id.eq.${other},addressee_id.eq.${me})`)
    .limit(1)
    .maybeSingle();
  fail(error);
  if (!data) return { state: 'none' };
  if (data.status === 'accepted') return { state: 'foodies', id: data.id };
  return { state: data.requester_id === me ? 'sent' : 'incoming', id: data.id };
}

export async function requestFoodie(me: string, other: string) {
  const { data, error } = await supabase
    .from('friendships')
    .insert({ requester_id: me, addressee_id: other, status: 'pending' })
    .select('id')
    .single();
  fail(error);
  return (data as { id: string }).id;
}

export async function acceptFoodie(id: string) {
  const { error } = await supabase
    .from('friendships')
    .update({ status: 'accepted', updated_at: new Date().toISOString() })
    .eq('id', id);
  fail(error);
}

/** Turns down or takes back a foodie request. The request is removed, so nothing is left pending for either side. */
export async function declineFoodie(id: string) {
  const { error } = await supabase.from('friendships').delete().eq('id', id).eq('status', 'pending');
  fail(error);
}

/** Stops being foodies. Either side can, and the other isn't told; adding each other again starts a new request. */
export async function removeFoodie(id: string) {
  const { error } = await supabase.from('friendships').delete().eq('id', id).eq('status', 'accepted');
  fail(error);
}

export type SpotRating = { score: number; updated_at: string; user: MiniProfile };

/** Everyone who rated a spot, best first. Ratings are public to every signed-in foodie. */
export async function placeRatings(placeId: string, limit = 50) {
  const { data, error } = await supabase
    .from('place_ratings')
    .select(`score, updated_at, user:profiles(${PROFILE_COLUMNS})`)
    .eq('place_id', placeId)
    .order('score', { ascending: false })
    .order('updated_at', { ascending: false })
    .limit(limit);
  fail(error);
  return ((data ?? []) as unknown as SpotRating[]).filter((row) => !!row.user);
}

const PAGE = 1000;

/** Every row of a query, a page at a time: the server never returns more than 1,000 rows at once. */
async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    fail(error);
    const next = (data ?? []) as T[];
    rows.push(...next);
    if (next.length < PAGE) return rows;
  }
}

/** Spots someone posted a plate at but hasn't rated yet, most recent visit first (as far as you can see their plates). */
export async function visitedUnrated(userId: string, rated: Set<string>): Promise<Visited[]> {
  const plates = await allRows<{ place_id: string; created_at: string; place: PlaceBase | null }>((from, to) =>
    supabase
      .from('posts')
      .select('place_id, created_at, place:places(*)')
      .eq('user_id', userId)
      .not('place_id', 'is', null)
      .order('created_at', { ascending: false })
      .order('id')
      .range(from, to)
  );
  const seen = new Set<string>();
  const out: Visited[] = [];
  for (const row of plates) {
    if (!row.place || rated.has(row.place_id) || seen.has(row.place_id)) continue;
    seen.add(row.place_id);
    out.push({ place_id: row.place_id, visited_at: row.created_at, place: row.place });
  }
  return out;
}

export type Visited = { place_id: string; visited_at: string; place: PlaceBase };

/** How many spots someone has been: rated, or posted a plate at. Plates you can't see are left out, not an error. */
export async function ratedCount(userId: string) {
  type Spot = { place_id: string };
  const [ratings, plates] = await Promise.all([
    allRows<Spot>((from, to) =>
      supabase.from('place_ratings').select('place_id').eq('user_id', userId).order('place_id').range(from, to)
    ),
    allRows<Spot>((from, to) =>
      supabase
        .from('posts')
        .select('place_id')
        .eq('user_id', userId)
        .not('place_id', 'is', null)
        .order('id')
        .range(from, to)
    ),
  ]);
  return new Set([...ratings, ...plates].map((row) => row.place_id)).size;
}

/** Someone to add: a foodie of your foodies (`mutual_count` > 0) or someone who leaves reviews (`review_count` > 0). */
export type Suggestion = MiniProfile & { mutual_count: number; mutual_names: string[]; review_count: number };

/**
 * Foodies of your foodies or, when you share no one, people who leave reviews. Skips anyone you're linked or blocked
 * with. The filter drops the random strangers the function returned before `suggest_reviewers_not_strangers`.
 */
export async function peopleYouMayKnow(limit = 12) {
  const { data, error } = await supabase.rpc('people_you_may_know', { p_limit: limit });
  fail(error);
  return ((data ?? []) as Suggestion[])
    .map((s) => ({
      ...s,
      mutual_count: s.mutual_count ?? 0,
      mutual_names: s.mutual_names ?? [],
      review_count: s.review_count ?? 0,
    }))
    .filter((s) => s.mutual_count > 0 || s.review_count > 0);
}

/** Reviews someone has written, newest first, with the spot each one is about. */
export type AuthoredReview = {
  id: string;
  place_id: string;
  body: string | null;
  photos: string[];
  dishes: string[];
  created_at: string;
  place: { id: string; name: string } | null;
};

/** The newest `limit` reviews, plus how many they have written in all. */
export async function reviewsBy(userId: string, limit = 30) {
  const { data, error, count } = await supabase
    .from('place_reviews')
    .select('id, place_id, body, photos, dishes, created_at, place:places(id, name)', { count: 'exact' })
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  fail(error);
  const reviews = ((data ?? []) as unknown as AuthoredReview[]).map((r) => ({
    ...r,
    photos: r.photos ?? [],
    dishes: r.dishes ?? [],
  }));
  return { reviews, total: Math.max(count ?? 0, reviews.length) };
}

export function personName(p: { display_name?: string | null; username?: string | null } | null | undefined) {
  return (p?.display_name || p?.username || 'foodie').toLowerCase();
}

export type ReviewerStats = { reviews: number; helpful: number; top_reviewer: boolean };

/** Thumbs up across someone's reviews, and whether that makes them a top reviewer (10 or more). */
export async function reviewerStats(userId: string): Promise<ReviewerStats | null> {
  const { data, error } = await supabase.rpc('reviewer_stats', { p_user: userId });
  fail(error);
  const row = (data ?? [])[0] as ReviewerStats | undefined;
  return row ?? null;
}

/** "12 found helpful · ⭐ top reviewer", or '' before anyone has voted. */
export function helpfulLine(stats: ReviewerStats | null): string {
  if (!stats || stats.helpful <= 0) return '';
  return [`👍 ${stats.helpful} found helpful`, stats.top_reviewer ? '⭐ top reviewer' : null].filter(Boolean).join(' · ');
}
