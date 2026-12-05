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

export type NudgeKind = 'whatcha_eating' | 'eat_reminder' | 'water' | 'pics' | 'lets_eat';

export const NUDGES: { kind: NudgeKind; emoji: string; label: string }[] = [
  { kind: 'whatcha_eating', emoji: '👀', label: 'what are you eating rn?' },
  { kind: 'eat_reminder', emoji: '🍽️', label: 'don’t forget to eat' },
  { kind: 'water', emoji: '💧', label: 'drink some water' },
  { kind: 'pics', emoji: '📸', label: 'pics or it didn’t happen' },
  { kind: 'lets_eat', emoji: '🍜', label: 'let’s grab food?' },
];
