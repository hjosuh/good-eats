/** The "how good eats works" tour: one page per idea, in the order someone new needs them. */
export type TutorialArt = 'welcome' | 'post' | 'unlock' | 'react' | 'circle' | 'rate' | 'recs' | 'you' | 'invite' | 'done';

export type TutorialStep = {
  art: TutorialArt;
  eyebrow: string;
  title: string;
  body: string;
  /** What to touch in the drawing, and what it says once you have. */
  tryIt?: string;
  tried?: string;
};

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    art: 'welcome',
    eyebrow: 'welcome',
    title: 'good eats, for foodies',
    body: 'snap what you eat, see what your friends are eating, and find your next favorite spot together.',
  },
  {
    art: 'post',
    eyebrow: 'post a plate',
    title: 'tap the middle button whenever you eat',
    body: 'take a photo of your food, then a quick selfie. add a caption, the spot, a song and who you ate with if you like.',
    tryIt: 'try it: tap the shutter',
    tried: 'that’s a plate',
  },
  {
    art: 'unlock',
    eyebrow: 'post to unlock',
    title: 'your plate unlocks theirs',
    body: 'your foodies’ plates for the day stay blurred until you’ve posted one. no streaks, no pressure, and you can add a missed meal later.',
    tryIt: 'try it: add your plate',
    tried: 'unlocked',
  },
  {
    art: 'react',
    eyebrow: 'react and comment',
    title: 'hype up a good meal',
    body: 'react with an emoji and an optional selfie, or leave a comment. type @ to mention a foodie. the bell shows what you missed.',
    tryIt: 'try it: pick a reaction',
    tried: 'maya will love that',
  },
  {
    art: 'circle',
    eyebrow: 'build your circle',
    title: 'good eats is better with friends',
    body: 'in the circle tab, send your invite link, find friends from your contacts, and nudge anyone who hasn’t eaten yet.',
    tryIt: 'try it: nudge maya',
    tried: 'maya felt that',
  },
  {
    art: 'rate',
    eyebrow: 'rate and review',
    title: 'score every spot from 1.0 to 5.0',
    body: 'open a spot from any plate or search, rate it, and write a review with photos and the dishes to order.',
    tryIt: 'try it: tap a score',
    tried: 'your circle sees it on the spot’s page',
  },
  {
    art: 'recs',
    eyebrow: 'find your next meal',
    title: 'recs from people you trust',
    body: 'the recs tab shows what your circle loves, what’s trending nearby and a map of rated spots. save the ones you want to try.',
    tryIt: 'try it: save a spot',
    tried: 'saved to want to try',
  },
  {
    art: 'you',
    eyebrow: 'your food diary',
    title: 'every meal, on a calendar',
    body: 'your profile keeps every plate, a map of where you eat most and the spots you’ve rated. find this tour again in settings.',
    tryIt: 'try it: fill the empty day',
    tried: 'every meal counts',
  },
  {
    art: 'invite',
    eyebrow: 'your people only',
    title: 'save 3 seats for friends',
    body: 'a private table for the people you actually eat with. each friend gets their own invite from you.',
  },
  {
    art: 'done',
    eyebrow: 'you’re all set',
    title: 'let’s eat',
    body: 'post your first plate, then bring your friends along. the more foodies you have, the better it gets.',
  },
];

export const tutorialSeenKey = (userId: string) => `goodeats.tutorial.${userId}`;
