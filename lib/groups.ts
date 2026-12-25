import { photosForPosts } from '@/lib/posts';
import type { MiniProfile, PlaceBase } from '@/lib/recs';
import { supabase } from '@/lib/supabase';
import { planDay, type PlanStatus } from '@/lib/together';
import type { PostWithPhotos } from '@/lib/types';

const PROFILE = 'id, username, display_name, avatar_url';
const PLACE = 'id, name, address, lat, lng, cuisine, price';

function fail(error: { message: string } | null) {
  if (error) throw error;
}

export type Poll = {
  id: string;
  creator_id: string;
  question: string;
  closes_at: string;
  created_at: string;
  options: { id: string; place: PlaceBase }[];
  members: MiniProfile[];
  votes: { option_id: string; user_id: string }[];
};

export type PlanMember = MiniProfile & {
  status: PlanStatus;
  attended: boolean | null;
  /** People they brought who aren't on the app, as they typed them. */
  plus_ones: string[];
};

export type Plan = {
  id: string;
  creator_id: string;
  title: string;
  starts_at: string;
  /** When whoever made it ended it. Until then nobody is marked as having come. */
  ended_at: string | null;
  poll_id: string | null;
  place: PlaceBase | null;
  members: PlanMember[];
};

export type PollSummary = { id: string; question: string; closes_at: string; voted: boolean };
export type PlanSummary = {
  id: string;
  title: string;
  starts_at: string;
  ended_at: string | null;
  place: Pick<PlaceBase, 'id' | 'name'> | null;
  /** You made it. */
  mine: boolean;
  status: PlanStatus;
  statuses: PlanStatus[];
  /** How many came, plus ones included, once it has ended. */
  came: number;
};

export async function createPoll(question: string, placeIds: string[], memberIds: string[], hours: number) {
  const { data, error } = await supabase.rpc('create_poll', {
    p_question: question.trim(),
    p_places: placeIds,
    p_members: memberIds,
    p_hours: hours,
  });
  fail(error);
  return data as string;
}

export async function loadPoll(id: string): Promise<Poll | null> {
  const { data, error } = await supabase
    .from('polls')
    .select(
      `id, creator_id, question, closes_at, created_at,
       options:poll_options(id, place:places(${PLACE})),
       members:poll_members(profile:profiles(${PROFILE})),
       votes:poll_votes(option_id, user_id)`
    )
    .eq('id', id)
    .maybeSingle();
  fail(error);
  if (!data) return null;
  type Row = Omit<Poll, 'members' | 'options'> & {
    options: { id: string; place: PlaceBase | null }[];
    members: { profile: MiniProfile | null }[];
  };
  const row = data as unknown as Row;
  return {
    ...row,
    options: row.options
      .filter((o): o is { id: string; place: PlaceBase } => !!o.place)
      .sort((a, b) => a.place.name.localeCompare(b.place.name)),
    members: row.members.map((m) => m.profile).filter((p): p is MiniProfile => !!p),
  };
}

/** Votes for one option, replacing any earlier vote; passing null takes the vote back. */
export async function votePoll(pollId: string, userId: string, optionId: string | null) {
  if (optionId === null) {
    const { error } = await supabase.from('poll_votes').delete().eq('poll_id', pollId).eq('user_id', userId);
    fail(error);
    return;
  }
  const { error } = await supabase
    .from('poll_votes')
    .upsert({ poll_id: pollId, user_id: userId, option_id: optionId }, { onConflict: 'poll_id,user_id' });
  fail(error);
}

export async function closePoll(id: string) {
  const { error } = await supabase.rpc('close_poll', { p_poll: id });
  fail(error);
}

export async function deletePoll(id: string) {
  const { error } = await supabase.from('polls').delete().eq('id', id);
  fail(error);
}

export async function leavePoll(id: string, userId: string) {
  const { error } = await supabase.from('poll_members').delete().eq('poll_id', id).eq('user_id', userId);
  fail(error);
}

export async function createPlan(input: {
  title: string;
  placeId: string | null;
  startsAt: Date;
  memberIds: string[];
  pollId?: string | null;
}) {
  const { data, error } = await supabase.rpc('create_plan', {
    p_title: input.title.trim(),
    p_place: input.placeId,
    p_starts_at: input.startsAt.toISOString(),
    p_members: input.memberIds,
    p_poll: input.pollId ?? null,
  });
  fail(error);
  return data as string;
}

export async function loadPlan(id: string): Promise<Plan | null> {
  const { data, error } = await supabase
    .from('plans')
    .select(
      `id, creator_id, title, starts_at, ended_at, poll_id, plus_ones, place:places(${PLACE}),
       members:plan_members(status, attended, plus_ones, profile:profiles(${PROFILE}))`
    )
    .eq('id', id)
    .maybeSingle();
  fail(error);
  if (!data) return null;
  type Row = Omit<Plan, 'members'> & {
    plus_ones: string[];
    members: (Omit<PlanMember, keyof MiniProfile> & { profile: MiniProfile | null })[];
  };
  const { plus_ones: plannersOwn, ...row } = data as unknown as Row;
  return {
    ...row,
    members: row.members
      .filter((m) => !!m.profile)
      .map((m) => ({ ...(m.profile as MiniProfile), status: m.status, attended: m.attended, plus_ones: m.plus_ones }))
      // The planner's are kept on the plan itself.
      .map((m) => (m.id === row.creator_id ? { ...m, plus_ones: plannersOwn } : m)),
  };
}

export async function answerPlan(planId: string, userId: string, status: Exclude<PlanStatus, 'invited'>) {
  const { error } = await supabase.from('plan_members').update({ status }).eq('plan_id', planId).eq('user_id', userId);
  fail(error);
}

export async function inviteToPlan(planId: string, memberIds: string[]) {
  const { error } = await supabase.rpc('invite_to_plan', { p_plan: planId, p_members: memberIds });
  fail(error);
}

/** Ends a plan you made and records who came. Calling it again changes who came. */
export async function endPlan(id: string, attendedIds: string[], plusOnes: string[]) {
  const { error } = await supabase.rpc('end_plan', { p_plan: id, p_attended: attendedIds, p_plus_ones: plusOnes });
  fail(error);
}

/** Names who you brought to a plan you came to, replacing any you named before. The planner's go through `endPlan`. */
export async function setMyPlusOnes(planId: string, names: string[]) {
  const { error } = await supabase.rpc('set_my_plus_ones', { p_plan: planId, p_names: names });
  fail(error);
}

export async function updatePlan(id: string, edit: { title?: string; starts_at?: string; place_id?: string | null }) {
  const { error } = await supabase.from('plans').update(edit).eq('id', id);
  fail(error);
}

export async function deletePlan(id: string) {
  const { error } = await supabase.from('plans').delete().eq('id', id);
  fail(error);
}

/** The plates the plan's people posted at its spot on its day, as far as you can see them. */
export async function planPlates(plan: Plan): Promise<PostWithPhotos[]> {
  if (!plan.place) return [];
  const { data, error } = await supabase
    .from('posts')
    .select(`*, profiles:profiles!posts_user_id_fkey(${PROFILE})`)
    .in(
      'user_id',
      plan.members.map((m) => m.id)
    )
    .eq('place_id', plan.place.id)
    .eq('eaten_on', planDay(plan.starts_at))
    .order('created_at', { ascending: true })
    .limit(40);
  fail(error);
  return photosForPosts((data ?? []) as PostWithPhotos[], { thumbs: true });
}

/** Your open polls and your plans, for the circle tab. Plans more than 30 days old are left out. */
export async function myGroups(userId: string): Promise<{ polls: PollSummary[]; plans: PlanSummary[] }> {
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();
  const [polls, plans] = await Promise.all([
    supabase
      .from('polls')
      .select('id, question, closes_at, votes:poll_votes(user_id)')
      .gt('closes_at', new Date().toISOString())
      .order('closes_at', { ascending: true })
      .limit(20),
    supabase
      .from('plans')
      .select('id, creator_id, title, starts_at, ended_at, plus_ones, place:places(id, name), members:plan_members(user_id, status, attended, plus_ones)')
      .gte('starts_at', since)
      .order('starts_at', { ascending: true })
      .limit(40),
  ]);
  fail(polls.error);
  fail(plans.error);
  type PollRow = { id: string; question: string; closes_at: string; votes: { user_id: string }[] };
  type PlanRow = {
    id: string;
    creator_id: string;
    title: string;
    starts_at: string;
    ended_at: string | null;
    plus_ones: string[];
    place: { id: string; name: string } | null;
    members: { user_id: string; status: PlanStatus; attended: boolean | null; plus_ones: string[] }[];
  };
  return {
    polls: ((polls.data ?? []) as unknown as PollRow[]).map((p) => ({
      id: p.id,
      question: p.question,
      closes_at: p.closes_at,
      voted: p.votes.some((v) => v.user_id === userId),
    })),
    plans: ((plans.data ?? []) as unknown as PlanRow[])
      .filter((p) => {
        const you = p.members.find((m) => m.user_id === userId);
        // One you said no to drops off once it's over, unless it's yours or you came after all.
        return p.creator_id === userId || you?.attended || you?.status !== 'out' || new Date(p.starts_at).getTime() > Date.now();
      })
      .map((p) => ({
        id: p.id,
        title: p.title,
        starts_at: p.starts_at,
        ended_at: p.ended_at,
        place: p.place,
        mine: p.creator_id === userId,
        status: p.members.find((m) => m.user_id === userId)?.status ?? 'invited',
        statuses: p.members.map((m) => m.status),
        came: p.members.filter((m) => m.attended).length + p.members.reduce((sum, m) => sum + m.plus_ones.length, p.plus_ones.length),
      })),
  };
}

export async function loadPlaceBase(id: string) {
  const { data, error } = await supabase.from('places').select(PLACE).eq('id', id).maybeSingle();
  fail(error);
  return (data ?? null) as PlaceBase | null;
}
