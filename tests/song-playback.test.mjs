import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = ts.transpileModule(
  readFileSync(new URL('../contexts/SongPreviewContext.tsx', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }
).outputText;

function playback({ saved = null, deferSaved = false, platform = 'android', silentRinger = false } = {}) {
  const effects = [];
  const clips = [];
  const writes = [];
  let restore;
  const savedValue = deferSaved ? new Promise((resolve) => { restore = resolve; }) : Promise.resolve(saved);
  let stateListener;
  let created = 0;
  let playsInSilentMode = false;
  const player = {
    playing: false,
    play() { this.playing = !silentRinger || playsInSilentMode; },
    pause() { this.playing = false; },
    replace(clip) { clips.push(clip.uri); },
    remove() {},
  };
  const modules = {
    react: {
      createContext: () => ({ Provider: 'provider' }),
      useCallback: (fn) => fn,
      useContext: () => {},
      useEffect: (fn) => effects.push(fn),
      useMemo: (fn) => fn(),
      useRef: (current) => ({ current }),
      useState: (initial) => [initial, () => {}],
    },
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }) },
    'react-native': {
      Platform: { OS: platform },
      AppState: {
        currentState: 'active',
        addEventListener: (_, listener) => {
          stateListener = listener;
          return { remove() {} };
        },
      },
    },
    expo: { requireOptionalNativeModule: () => ({}) },
    '@react-native-async-storage/async-storage': {
      __esModule: true,
      default: {
        getItem: () => savedValue,
        setItem: async (key, value) => { writes.push([key, value]); },
      },
    },
    'expo-audio': {
      createAudioPlayer: () => { created++; return player; },
      setAudioModeAsync: async (mode) => { playsInSilentMode = mode.playsInSilentMode; },
    },
    '@/lib/songPreview': { fetchPreviewUrl: async (song) => `https://audio.apple.com/${song}.m4a` },
  };
  const exports = {};
  runInNewContext(source, {
    exports,
    require: (id) => {
      assert.ok(id in modules, `unexpected import: ${id}`);
      return modules[id];
    },
    console,
    setInterval: () => 1,
    clearInterval() {},
  });
  const value = exports.SongPreviewProvider({ children: null }).props.value;
  const cleanups = effects.map((effect) => effect());
  return {
    value, player, clips, writes, restore,
    created: () => created,
    appState: (state) => stateListener(state),
    cleanup: () => cleanups.forEach((cleanup) => cleanup?.()),
  };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test('a silent ringer does not mute Android media, but still silences iPhone previews', async () => {
  for (const platform of ['android', 'ios']) {
    const audio = playback({ saved: '0', platform, silentRinger: true });
    try {
      audio.value.claim('feed', 'first');
      await settle();
      assert.equal(audio.player.playing, platform === 'android', platform);
      audio.value.setMuted(true);
      await settle();
      assert.equal(audio.player.playing, false);
    } finally {
      audio.cleanup();
    }
  }
});

test('Android plays a post preview, follows the active screen, and releases playback', async () => {
  const audio = playback({ saved: '0' });
  try {
    audio.value.claim('feed', 'first');
    await settle();
    assert.equal(audio.created(), 1);
    assert.equal(audio.player.playing, true);
    assert.deepEqual(audio.clips, ['https://audio.apple.com/first.m4a']);

    audio.value.claim('viewer', 'second');
    await settle();
    assert.equal(audio.clips.at(-1), 'https://audio.apple.com/second.m4a');
    audio.value.release('viewer');
    await settle();
    assert.equal(audio.clips.at(-1), 'https://audio.apple.com/first.m4a');
    assert.equal(audio.created(), 1);

    audio.value.release('feed');
    await settle();
    assert.equal(audio.player.playing, false);
  } finally {
    audio.cleanup();
  }
});

test('Android preview respects mute and stops while the app is in the background', async () => {
  const audio = playback({ saved: '0' });
  try {
    audio.value.claim('feed', 'first');
    await settle();
    audio.value.toggleMuted();
    await settle();
    assert.equal(audio.player.playing, false);
    audio.value.toggleMuted();
    await settle();
    assert.equal(audio.player.playing, true);

    audio.appState('background');
    await settle();
    assert.equal(audio.player.playing, false);
    audio.appState('active');
    await settle();
    assert.equal(audio.player.playing, true);
  } finally {
    audio.cleanup();
  }
});

test('a remembered mute keeps previews silent from the very first post', async () => {
  const audio = playback({ deferSaved: true });
  try {
    audio.value.claim('feed', 'first');
    await settle();
    assert.equal(audio.player.playing, false, 'nothing plays until the saved choice is known');

    audio.restore('1');
    await settle();
    assert.deepEqual(audio.clips, ['https://audio.apple.com/first.m4a']);
    assert.equal(audio.player.playing, false);

    audio.value.setMuted(false);
    await settle();
    assert.equal(audio.player.playing, true);
    audio.value.setMuted(true);
    await settle();
    assert.equal(audio.player.playing, false);
  } finally {
    audio.cleanup();
  }
});

test('turning the sound on before the saved choice loads is not undone by it', async () => {
  const audio = playback({ deferSaved: true });
  try {
    audio.value.setMuted(false);
    audio.value.claim('feed', 'first');
    audio.restore('1');
    await settle();
    assert.equal(audio.player.playing, true);
  } finally {
    audio.cleanup();
  }
});

test('the mute choice is saved so it survives a restart', async () => {
  const audio = playback({ saved: '0' });
  try {
    await settle();
    audio.value.toggleMuted();
    audio.value.toggleMuted();
    audio.value.setMuted(true);
    await settle();
    assert.deepEqual(audio.writes, [
      ['goodeats.songMuted', '1'],
      ['goodeats.songMuted', '0'],
      ['goodeats.songMuted', '1'],
    ]);
  } finally {
    audio.cleanup();
  }
});

test('songs stay silent until someone turns the sound on', async () => {
  const audio = playback({ saved: null });
  try {
    audio.value.claim('feed', 'first');
    await settle();
    assert.equal(audio.player.playing, false);
    audio.value.toggleMuted();
    await settle();
    assert.equal(audio.player.playing, true);
  } finally {
    audio.cleanup();
  }
});
