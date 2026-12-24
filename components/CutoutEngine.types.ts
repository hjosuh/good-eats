import type { CutoutJob, CutoutReply, LiveCamera } from '@/lib/cutoutPage';

export type CutoutEngineProps = {
  /** The photo to cut out. A new `id` starts a new one. */
  job: CutoutJob | null;
  /** Shows the live pop out from this camera, `width` wide. Null hides it and turns the camera off. */
  live: LiveCamera | null;
  width: number;
  /** Goes up by one to take the picture. */
  shots: number;
  onReply: (reply: CutoutReply) => void;
};
