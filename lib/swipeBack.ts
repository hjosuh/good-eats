/** Whether a left-to-right swipe, once let go, went far or fast enough to go back. Pure, so tests can load it. */
export function swipesBack(distance: number, velocity: number, width: number) {
  'worklet';
  if (distance <= 0 || velocity < -100) return false;
  return distance > width / 3 || (distance > 40 && velocity > 600);
}
