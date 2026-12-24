import type { CutoutJob, CutoutReply } from '@/lib/cutoutPage';

export type CutoutEngineProps = {
  /** The photo to cut out. A new `id` starts a new one. */
  job: CutoutJob | null;
  onReply: (reply: CutoutReply) => void;
};
