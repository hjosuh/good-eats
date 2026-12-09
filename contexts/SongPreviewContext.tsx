import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { fetchPreviewUrl } from '@/lib/songPreview';

type AudioModule = typeof import('expo-audio');
type Player = import('expo-audio').AudioPlayer;

/** Song previews come from Apple Music, so they only play on iPhone for now. */
export const songPreviewsSupported = Platform.OS === 'ios';

// Builds made before expo-audio was added have no native module; previews then stay silent.
function loadAudio(): AudioModule | null {
  if (!songPreviewsSupported) return null;
  try {
    if (!requireOptionalNativeModule('ExpoAudio')) return null;
    return require('expo-audio') as AudioModule;
  } catch {
    return null;
  }
}

type Claim = { owner: string; song: string | null };

type Value = {
  /** The song whose preview is loaded for the post on screen (audible unless muted). */
  current: string | null;
  muted: boolean;
  toggleMuted: () => void;
  claim: (owner: string, song: string | null) => void;
  release: (owner: string) => void;
};

const SongPreviewContext = createContext<Value>({
  current: null,
  muted: false,
  toggleMuted: () => {},
  claim: () => {},
  release: () => {},
});

/**
 * Plays the 30 second Apple Music preview of the post on screen. Screens claim the song they are
 * showing; the most recent claim wins, so a plate viewer opened over the feed takes over and hands
 * back when it closes. Playback stops in the background and respects the silent switch.
 */
export function SongPreviewProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const claims = useRef<Claim[]>([]);
  const audio = useRef<AudioModule | null | undefined>(undefined);
  const player = useRef<Player | null>(null);
  const ready = useRef<Promise<void> | null>(null);
  const loaded = useRef<string | null>(null);
  const request = useRef(0);
  const fade = useRef<ReturnType<typeof setInterval> | null>(null);
  const mutedRef = useRef(false);
  const appActive = useRef(AppState.currentState === 'active');

  const getPlayer = useCallback((): Player | null => {
    if (audio.current === undefined) audio.current = loadAudio();
    const module = audio.current;
    if (!module) return null;
    if (!player.current) {
      player.current = module.createAudioPlayer(null, { updateInterval: 1000 });
      player.current.loop = true;
      ready.current = module
        .setAudioModeAsync({
          playsInSilentMode: false,
          interruptionMode: 'doNotMix',
          shouldPlayInBackground: false,
          allowsRecording: false,
        })
        .catch(() => {});
    }
    return player.current;
  }, []);

  const stopFade = useCallback(() => {
    if (fade.current) clearInterval(fade.current);
    fade.current = null;
  }, []);

  const pause = useCallback(() => {
    stopFade();
    if (player.current?.playing) player.current.pause();
  }, [stopFade]);

  const play = useCallback(
    (target: Player) => {
      if (target.playing) return;
      stopFade();
      target.volume = 0;
      target.play();
      let volume = 0;
      fade.current = setInterval(() => {
        volume = Math.min(1, volume + 0.08);
        target.volume = volume;
        if (volume >= 1) stopFade();
      }, 40);
    },
    [stopFade]
  );

  const sync = useCallback(async () => {
    const top = claims.current[claims.current.length - 1];
    const song = appActive.current ? top?.song ?? null : null;
    const id = ++request.current;
    if (!song) {
      pause();
      setCurrent(null);
      return;
    }
    const target = getPlayer();
    if (!target) return;
    if (loaded.current !== song) {
      pause();
      setCurrent(null);
      const preview = await fetchPreviewUrl(song);
      await ready.current;
      if (id !== request.current || !preview) return;
      target.replace({ uri: preview });
      loaded.current = song;
    }
    setCurrent(song);
    if (mutedRef.current) pause();
    else play(target);
  }, [getPlayer, pause, play]);

  const claim = useCallback(
    (owner: string, song: string | null) => {
      const existing = claims.current.find((c) => c.owner === owner);
      if (existing) {
        if (existing.song === song) return;
        existing.song = song;
      } else {
        claims.current.push({ owner, song });
      }
      sync();
    },
    [sync]
  );

  const release = useCallback(
    (owner: string) => {
      const before = claims.current.length;
      claims.current = claims.current.filter((c) => c.owner !== owner);
      if (claims.current.length !== before) sync();
    },
    [sync]
  );

  const toggleMuted = useCallback(() => {
    mutedRef.current = !mutedRef.current;
    setMuted(mutedRef.current);
    sync();
  }, [sync]);

  useEffect(() => {
    if (!songPreviewsSupported) return;
    const subscription = AppState.addEventListener('change', (state) => {
      const active = state === 'active';
      if (active === appActive.current) return;
      appActive.current = active;
      sync();
    });
    return () => {
      subscription.remove();
      stopFade();
      player.current?.remove();
      player.current = null;
    };
  }, [sync, stopFade]);

  const value = useMemo(
    () => ({ current, muted, toggleMuted, claim, release }),
    [current, muted, toggleMuted, claim, release]
  );

  return <SongPreviewContext.Provider value={value}>{children}</SongPreviewContext.Provider>;
}

export function useSongPreview() {
  return useContext(SongPreviewContext);
}

/** Asks for `song` to play while `active`; pass the song of the post that fills the screen. */
export function useSongFocus(owner: string, song: string | null | undefined, active: boolean) {
  const { claim, release } = useSongPreview();
  useEffect(() => {
    if (!songPreviewsSupported) return;
    if (active) claim(owner, song ?? null);
    else release(owner);
  }, [owner, song, active, claim, release]);
  useEffect(() => () => release(owner), [owner, release]);
}
