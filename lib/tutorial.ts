/** The "how good eats works" tour: one page per idea, in the order someone new needs them. */
export type TutorialArt = 'welcome' | 'post' | 'unlock' | 'react' | 'circle' | 'rate' | 'recs' | 'you' | 'done';

export type TutorialStep = {
  art: TutorialArt;
  eyebrow: string;
  title: string;
  body: string;
  /** Short how-to lines under the body. */
  tips?: string[];
};

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    art: 'welcome',
    eyebrow: 'welcome',
    title: 'good eats, for foodies',
    body: 'snap what you eat, see what your friends are eating, and find your next favorite spot together.',
    tips: ['takes about a minute', 'swipe or tap next to keep going'],
  },
  {
    art: 'post',
    eyebrow: 'step 1 · post a plate',
    title: 'tap the middle button whenever you eat',
    body: 'take a photo of your food, then a quick selfie. add a caption, the spot and a song if you like.',
    tips: ['post as many times a day as you want', 'tag who you ate with so it lands on their calendar too'],
  },
  {
    art: 'unlock',
    eyebrow: 'step 2 · post to unlock',
    title: 'your plate unlocks theirs',
    body: 'your foodies’ plates for the day stay blurred until you’ve posted one of your own. no streaks, no pressure.',
    tips: ['forgot one? add it late from your calendar', 'the feed is just today, so it’s always fresh'],
  },
  {
    art: 'react',
    eyebrow: 'step 3 · react and comment',
    title: 'hype up a good meal',
    body: 'react with an emoji and an optional selfie, or leave a comment. type @ to mention a foodie.',
    tips: ['tap a plate to open it, long-press to react fast', 'the bell on the feed shows everything you missed'],
  },
  {
    art: 'circle',
    eyebrow: 'step 4 · build your circle',
    title: 'good eats is better with friends',
    body: 'send your invite link, find friends from your contacts, and nudge anyone who hasn’t eaten yet.',
    tips: ['circle is the second tab at the bottom', '“people you may know” is at the bottom of it'],
  },
  {
    art: 'rate',
    eyebrow: 'step 5 · rate and review',
    title: 'score every spot from 1.0 to 5.0',
    body: 'open a spot from any plate or search, rate it, and write a review with photos and the dishes to order.',
    tips: ['thumbs up the reviews that helped you, thumbs down the ones that didn’t', 'see something off? tap … to report it'],
  },
  {
    art: 'recs',
    eyebrow: 'step 6 · find your next meal',
    title: 'recs from people you trust',
    body: 'the recs tab shows what your circle loves, what’s trending nearby and a map of every rated spot.',
    tips: ['save spots to want to try or your own lists', 'send a spot to a foodie with a note'],
  },
  {
    art: 'you',
    eyebrow: 'step 7 · your food diary',
    title: 'every meal, on a calendar',
    body: 'your profile keeps a calendar of every plate, a map of where you eat most and the spots you’ve rated.',
    tips: ['tap an empty day to add a meal you missed', 'find this tour again in settings'],
  },
  {
    art: 'done',
    eyebrow: 'you’re all set',
    title: 'let’s eat',
    body: 'post your first plate, then bring your friends along. the more foodies you have, the better it gets.',
  },
];

export const tutorialSeenKey = (userId: string) => `goodeats.tutorial.${userId}`;
