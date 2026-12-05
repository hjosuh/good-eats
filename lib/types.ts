export type FriendshipStatus = 'pending' | 'accepted' | 'blocked';

export type Profile = {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  created_at: string;
};

export type DailyWindow = {
  id: string;
  window_date: string;
  opens_at: string;
  closes_at: string;
  created_at: string;
};

export type Post = {
  id: string;
  user_id: string;
  window_date: string;
  food_path: string;
  selfie_path: string | null;
  caption: string | null;
  created_at: string;
  profiles?: Profile | null;
};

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

export type WindowPhase = 'before' | 'open' | 'after';
