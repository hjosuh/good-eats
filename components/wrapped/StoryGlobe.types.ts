import type { GlobeCommand, GlobeConfig, GlobeEvent } from '@/components/wrapped/globePage';

export type StoryGlobeHandle = { tell: (command: GlobeCommand) => void };

export type StoryGlobeProps = {
  /** Read once. A different trip needs a different `key`. */
  config: GlobeConfig;
  onEvent: (event: GlobeEvent) => void;
};
