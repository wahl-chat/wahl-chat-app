import { describe, expect, it } from 'bun:test';
import type { StorageLike } from '@/lib/browser-storage';
import {
  type SubtitleVideo,
  createWatchCounter,
  watchSubtitleMode,
} from './speech-player';

type Listener = () => void;

class FakeTarget {
  listeners = new Map<string, Set<Listener>>();
  addEventListener(type: string, listener: Listener) {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }
  removeEventListener(type: string, listener: Listener) {
    this.listeners.get(type)?.delete(listener);
  }
  fire(type: string) {
    for (const listener of this.listeners.get(type) ?? []) {
      listener();
    }
  }
}

class FakeTracks extends FakeTarget {
  [index: number]: { kind: string; language: string; mode: TextTrackMode };
  length = 1;
  constructor(track: { kind: string; language: string; mode: TextTrackMode }) {
    super();
    this[0] = track;
  }
}

class FakeVideo extends FakeTarget {
  readyState = 0;
  constructor(public textTracks: FakeTracks) {
    super();
  }
}

function setup(locale: 'de' | 'en', entries: Record<string, string> = {}) {
  const track = {
    kind: 'subtitles',
    language: locale,
    mode: 'disabled' as TextTrackMode,
  };
  const video = new FakeVideo(new FakeTracks(track));
  const storage: StorageLike = {
    getItem: (key) => entries[key] ?? null,
    setItem: (key, value) => {
      entries[key] = value;
    },
  };
  let played = false;
  const toggled: boolean[] = [];
  const showing: boolean[] = [];
  const stop = watchSubtitleMode(video as unknown as SubtitleVideo, {
    srclang: locale,
    locale,
    storage: () => storage,
    hasPlayed: () => played,
    onShowing: (on) => showing.push(on),
    onToggled: (on) => toggled.push(on),
  });
  // The component marks the player as played on its own `play` handler.
  const play = () => {
    played = true;
    video.fire('play');
  };
  return { track, video, entries, toggled, showing, play, stop };
}

describe('watchSubtitleMode', () => {
  it('sets the mode on play and does not save its own change', () => {
    const { track, video, entries, toggled, play } = setup('en');
    play();
    expect(track.mode).toBe('showing');
    video.textTracks.fire('change');
    expect(entries).toEqual({});
    expect(toggled).toEqual([]);
  });

  it('saves and reports a menu change after play', () => {
    const { track, video, entries, toggled, showing, play } = setup('en');
    play();
    track.mode = 'disabled';
    video.textTracks.fire('change');
    expect(entries).toEqual({ 'video:subtitles:en': 'off' });
    expect(toggled).toEqual([false]);
    expect(showing.at(-1)).toBe(false);
  });

  it('turns German subtitles on from the menu', () => {
    const { track, video, entries, toggled, play } = setup('de');
    play();
    expect(track.mode).toBe('disabled');
    track.mode = 'showing';
    video.textTracks.fire('change');
    expect(entries).toEqual({ 'video:subtitles:de': 'on' });
    expect(toggled).toEqual([true]);
  });

  it('ignores a change the browser makes before the first play', () => {
    const { track, video, entries, toggled } = setup('de');
    track.mode = 'showing';
    video.textTracks.fire('change');
    expect(entries).toEqual({});
    expect(toggled).toEqual([]);
  });

  it('applies the choice at once to a video that already has metadata', () => {
    const track = {
      kind: 'subtitles',
      language: 'en',
      mode: 'disabled' as TextTrackMode,
    };
    const video = new FakeVideo(new FakeTracks(track));
    video.readyState = 1;
    watchSubtitleMode(video as unknown as SubtitleVideo, {
      srclang: 'en',
      locale: 'en',
      storage: () => null,
      hasPlayed: () => true,
      onShowing: () => {},
      onToggled: () => {},
    });
    expect(track.mode).toBe('showing');
  });

  it('stops listening on cleanup', () => {
    const { track, video, entries, play, stop } = setup('en');
    play();
    stop();
    track.mode = 'disabled';
    video.textTracks.fire('change');
    expect(entries).toEqual({});
  });
});

describe('createWatchCounter', () => {
  it('does not count the muted start of the detail view', () => {
    const counter = createWatchCounter();
    expect(counter.played(true)).toBe(false);
    expect(counter.unmuted(false)).toBe(true);
    expect(counter.played(false)).toBe(false);
  });

  it('counts a play with sound once per player', () => {
    const counter = createWatchCounter();
    expect(counter.played(false)).toBe(true);
    expect(counter.played(false)).toBe(false);
    expect(counter.unmuted(false)).toBe(false);
  });

  it('leaves an unmute of a paused video to the play it starts', () => {
    const counter = createWatchCounter();
    expect(counter.played(true)).toBe(false);
    expect(counter.unmuted(true)).toBe(false);
    expect(counter.played(false)).toBe(true);
  });
});
