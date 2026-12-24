import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo';
import { fetchPreviewUrl } from '@/lib/songPreview';

type AudioModule = typeof import('expo-audio');
type Player = import('expo-audio').AudioPlayer;

export const songPreviewsSupported = Platform.OS === 'ios' || Platform.OS === 'android';

const MUTED_KEY = 'goodeats.songMuted';

// Builds made before expo-audio was added have no native module; previews then stay silent.
function loadAudio(): AudioModule | null {
  if (!songPreviewsSupported) return null;
  try {
    if (!requireOptionalNativeModule('ExpoAudio')) {
      console.warn('Song previews require a build with ExpoAudio.');
      return null;
    }
    return require('expo-audio') as AudioModule;
  } catch (error) {
    console.warn('Could not load song preview audio:', error);
    return null;
  }
}

type Claim = { owner: string; song: string | null };

type Value = {
  /** The song whose preview is loaded for the post on screen (audible unless muted). */
  current: string | null;
  /** Previews stay silent while muted. The choice is remembered across launches. */
  muted: boolean;
  setMuted: (muted: boolean) => void;
  toggleMuted: () => void;
  claim: (owner: string, song: string | null) => void;
  release: (owner: string) => void;
};

const SongPreviewContext = createContext<Value>({
  current: null,
  muted: false,
  setMuted: () => {},
  toggleMuted: () => {},
  claim: () => {},
  release: () => {},
});

/**
 * Plays the 30 second Apple Music preview of the post on screen. Screens claim the song they are
 * showing; the most recent claim wins, so a plate viewer opened over the feed takes over and hands
 * back when it closes. Playback stops in the background and respects the iPhone silent switch.
 */
export function SongPreviewProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<string | null>(null);
  const [muted, setMutedState] = useState(true);
  const claims = useRef<Claim[]>([]);
  const audio = useRef<AudioModule | null | undefined>(undefined);
  const player = useRef<Player | null>(null);
  const ready = useRef<Promise<void> | null>(null);
  const restored = useRef<Promise<void> | null>(null);
  const touched = useRef(false);
  const loaded = useRef<string | null>(null);
  const request = useRef(0);
  const fade = useRef<ReturnType<typeof setInterval> | null>(null);
  const mutedRef = useRef(true);
  const appActive = useRef(AppState.currentState === 'active');

  // Songs start silent: they play only once someone has tapped a speaker (or the switch in settings). That choice is
  // read once, and playback waits for it.
  const whenRestored = useCallback(() => {
    restored.current ??= AsyncStorage.getItem(MUTED_KEY)
      .then((saved) => {
        if (saved !== '0' || touched.current) return;
        mutedRef.current = false;
        setMutedState(false);
      })
      .catch(() => {});
    return restored.current;
  }, []);

  const getPlayer = useCallback((): Player | null => {
    if (audio.current === undefined) audio.current = loadAudio();
    const module = audio.current;
    if (!module) return null;
    if (!player.current) {
      player.current = module.createAudioPlayer(null, { updateInterval: 1000 });
      player.current.loop = true;
      ready.current = module
        .setAudioModeAsync({
          // Android's ringer controls calls and notifications, not the user's media volume.
          playsInSilentMode: Platform.OS === 'android',
          interruptionMode: 'doNotMix',
          shouldPlayInBackground: false,
          allowsRecording: false,
        })
        .catch((error) => console.warn('Could not set song preview audio mode:', error));
    }
    return player.current;
  }, []);

  const stopFade = useCallback(() => {
    if (fade.current) clearInterval(fade.current);
    fade.current = null;
  }, []);

  const pause = useCallback(() => {
    stopFade();
    // `playing` is false while a clip is still buffering, but the play request is pending, so always pause.
    player.current?.pause();
  }, [stopFade]);

  const play = useCallback(
    (target: Player) => {
      if (target.playing && target.volume >= 1) return;
      stopFade();
      let volume = target.playing ? target.volume : 0;
      target.volume = volume;
      target.play();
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
    await ready.current;
    await whenRestored();
    if (id !== request.current) return;
    if (loaded.current !== song) {
      pause();
      setCurrent(null);
      const preview = await fetchPreviewUrl(song);
      if (id !== request.current || !preview) return;
      target.replace({ uri: preview });
      loaded.current = song;
    }
    setCurrent(song);
    if (mutedRef.current) pause();
    else play(target);
  }, [getPlayer, pause, play, whenRestored]);

  const claim = useCallback(
    (owner: string, song: string | null) => {
      const existing = claims.current.find((c) => c.owner === owner);
      if (existing) {
        if (existing.song === song) return;
        existing.song = song;
      } else {
        claims.current.push({ owner, song });
      }
      sync().catch((error) => console.warn('Could not play song preview:', error));
    },
    [sync]
  );

  const release = useCallback(
    (owner: string) => {
      const before = claims.current.length;
      claims.current = claims.current.filter((c) => c.owner !== owner);
      if (claims.current.length !== before) {
        sync().catch((error) => console.warn('Could not update song preview:', error));
      }
    },
    [sync]
  );

  const setMuted = useCallback(
    (next: boolean) => {
      touched.current = true;
      AsyncStorage.setItem(MUTED_KEY, next ? '1' : '0').catch(() => {});
      if (mutedRef.current === next) return;
      mutedRef.current = next;
      setMutedState(next);
      sync().catch((error) => console.warn('Could not update song preview volume:', error));
    },
    [sync]
  );

  const toggleMuted = useCallback(() => setMuted(!mutedRef.current), [setMuted]);

  useEffect(() => {
    if (songPreviewsSupported) whenRestored();
  }, [whenRestored]);

  useEffect(() => {
    if (!songPreviewsSupported) return;
    const subscription = AppState.addEventListener('change', (state) => {
      const active = state === 'active';
      if (active === appActive.current) return;
      appActive.current = active;
      sync().catch((error) => console.warn('Could not resume song preview:', error));
    });
    return () => {
      subscription.remove();
      stopFade();
      player.current?.remove();
      player.current = null;
    };
  }, [sync, stopFade]);

  const value = useMemo(
    () => ({ current, muted, setMuted, toggleMuted, claim, release }),
    [current, muted, setMuted, toggleMuted, claim, release]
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
