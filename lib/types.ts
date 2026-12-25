export type FriendshipStatus = 'pending' | 'accepted' | 'blocked';

export type Profile = {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  created_at: string;
};

export type Post = {
  id: string;
  user_id: string;
  eaten_on: string;
  food_path: string;
  selfie_path: string | null;
  caption: string | null;
  location_name: string | null;
  location_lat: number | null;
  location_lng: number | null;
  location_address: string | null;
  apple_music_url: string | null;
  apple_music_title: string | null;
  apple_music_artist: string | null;
  apple_music_artwork_url: string | null;
  /** The rated spot this plate was eaten at, when the location was a named venue. */
  place_id?: string | null;
  /** Hour of day on the poster's clock (0–23), for late-night spots. */
  local_hour?: number | null;
  /** What they ordered ("spicy rigatoni"); feeds the spot's "what to order". */
  dish?: string | null;
  /** Logged after the fact, for a day or meal that was missed; these never alert the circle. */
  backdated?: boolean;
  created_at: string;
  profiles?: Profile | null;
  /** Foodies tagged as eating with the owner, when the query embeds them (`POST_TAGS`). */
  tags?: PostTag[];
};

export type PostTag = {
  user_id: string;
  profiles: Pick<Profile, 'username' | 'display_name'> | null;
};

/** Embeds a plate's "ate with" tags in a posts query. */
export const POST_TAGS = 'tags:post_tags(user_id, profiles:profiles!post_tags_user_id_fkey(username, display_name))';

export type PostWithPhotos = Post & {
  foodUrl: string | null;
  selfieUrl: string | null;
  /** Small copies for grids, when the plate has them (plates from before thumbnails don't). */
  foodThumbUrl?: string | null;
  selfieThumbUrl?: string | null;
};

export type PostComment = {
  id: string;
  post_id: string;
  user_id: string;
  body: string;
  created_at: string;
  profiles: Pick<Profile, 'username' | 'display_name' | 'avatar_url'> | null;
};

export type PostReaction = {
  post_id: string;
  user_id: string;
  emoji: string;
  photo_path: string | null;
  created_at: string;
  profiles: Pick<Profile, 'username' | 'display_name' | 'avatar_url'> | null;
  photoUrl?: string | null;
};

/** The comments and reactions a feed card shows under a plate; the plate viewer loads them all. */
export type ResponsePreview = {
  comment_count?: { count: number }[];
  /** Newest first. */
  latest_comments?: PostComment[];
  reactions?: Pick<PostReaction, 'emoji' | 'user_id'>[];
};

/** What the plate viewer opens ready to do: take a reaction selfie, or type a comment. */
export type ResponseAction = 'react' | 'comment';

export type Friendship = {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: FriendshipStatus;
  created_at: string;
  updated_at: string;
  requester?: Profile | null;
  addressee?: Profile | null;
};

export type NudgeKind = 'whatcha_eating' | 'eat_reminder' | 'water' | 'pics' | 'lets_eat' | 'gym';

export const NUDGES: { kind: NudgeKind; emoji: string; label: string }[] = [
  { kind: 'whatcha_eating', emoji: '👀', label: 'what are you eating rn?' },
  { kind: 'eat_reminder', emoji: '🍽️', label: 'don’t forget to eat' },
  { kind: 'water', emoji: '💧', label: 'drink some water' },
  { kind: 'pics', emoji: '📸', label: 'pics or it didn’t happen' },
  { kind: 'lets_eat', emoji: '🍜', label: 'let’s grab food?' },
  { kind: 'gym', emoji: '💪', label: 'go gym go go go' },
];
