import { useEffect, useId, useState } from 'react';
import { songPreviewsSupported, useSongFocus } from '@/contexts/SongPreviewContext';
import { shuffled } from '@/lib/recap';
import { fetchPreviewUrl } from '@/lib/songPreview';

/** Songs looked up for one play, and the most of them that get used. A few spare, since some have no preview. */
const LOOK_UP = 6;
const USED = 4;
/** Slides that share a song, so it has time to be heard. */
const SLIDES_PER_SONG = 3;

/**
 * Plays previews of the songs someone posted with their plates behind the story, picked at random each time it's
 * opened and changing every few slides. The feed's mute choice and the phone's silent switch still apply.
 */
export function useStorySong(songs: string[] | undefined, index: number) {
  const owner = useId();
  const [playable, setPlayable] = useState<string[]>([]);
  useEffect(() => {
    if (!songs?.length || !songPreviewsSupported) return;
    let alive = true;
    const picked = shuffled(songs).slice(0, LOOK_UP);
    // All at once and only then: the song on now shouldn't change because another lookup came back.
    Promise.all(picked.map(fetchPreviewUrl)).then((previews) => {
      if (alive) setPlayable(picked.filter((_, i) => previews[i]).slice(0, USED));
    });
    return () => {
      alive = false;
    };
  }, [songs]);
  const song = playable.length ? playable[Math.floor(index / SLIDES_PER_SONG) % playable.length] : null;
  // Claims silence too, so the feed's song doesn't play on under the story.
  useSongFocus(owner, song, true);
  return song;
}
