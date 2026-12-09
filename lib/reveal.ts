export type Span = { top: number; bottom: number };

/**
 * How far a scroll view has to scroll (positive = down) for `target` to sit
 * fully inside `viewport` with `margin` of air around it. A target taller than
 * the viewport lines up its top edge so the start of it stays readable.
 */
export function revealDelta(target: Span, viewport: Span, margin = 16): number {
  const room = viewport.bottom - viewport.top - margin * 2;
  let delta = 0;
  if (target.bottom - target.top > room) {
    delta = target.top - (viewport.top + margin);
  } else if (target.bottom > viewport.bottom - margin) {
    delta = target.bottom - (viewport.bottom - margin);
  } else if (target.top < viewport.top + margin) {
    delta = target.top - (viewport.top + margin);
  }
  return Math.abs(delta) < 1 ? 0 : delta;
}
