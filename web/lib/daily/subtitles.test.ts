import { describe, expect, it } from 'bun:test';
import type { StorageLike } from '@/lib/browser-storage';
import type { CardVideo } from '@/lib/firebase/firebase.types';
import { saveSubtitlesChoice, subtitleTrack, subtitlesOn } from './subtitles';

function fakeStorage(entries: Record<string, string> = {}): StorageLike & {
  entries: Record<string, string>;
} {
  return {
    entries,
    getItem: (key) => entries[key] ?? null,
    setItem: (key, value) => {
      entries[key] = value;
    },
  };
}

const CARD: CardVideo = {
  video_url: 'https://video/a.mp4',
  start: 12,
  poster_url: null,
  speaker: 'Anna',
  party_name: 'SPD',
  subtitles: {
    shift: 3.5,
    tracks: {
      de: '7655857/ab12cd34ef56ab12cd34.de.vtt',
      en: '7655857/ab12cd34ef56ab12cd34.en.vtt',
    },
    source_hash: 'ab12',
    attempts: 0,
  },
};

describe('subtitleTrack', () => {
  it('serves the page locale’s file from our own origin', () => {
    expect(subtitleTrack(CARD, 'en')).toEqual({
      src: '/feed-subtitles/7655857/ab12cd34ef56ab12cd34.en.vtt',
      srclang: 'en',
    });
    expect(subtitleTrack(CARD, 'de')).toEqual({
      src: '/feed-subtitles/7655857/ab12cd34ef56ab12cd34.de.vtt',
      srclang: 'de',
    });
  });

  it('offers no other language when the page locale has no file', () => {
    const germanOnly: CardVideo = {
      ...CARD,
      subtitles: {
        shift: 3.5,
        tracks: { de: '7655857/ab12.de.vtt' },
        source_hash: 'ab12',
        attempts: 1,
      },
    };
    expect(subtitleTrack(germanOnly, 'en')).toBeNull();
  });

  it('has nothing without stored subtitles or a card', () => {
    expect(subtitleTrack({ ...CARD, subtitles: null }, 'de')).toBeNull();
    expect(subtitleTrack({ ...CARD, subtitles: undefined }, 'de')).toBeNull();
    expect(subtitleTrack(null, 'de')).toBeNull();
    expect(subtitleTrack(undefined, 'en')).toBeNull();
  });

  it('has nothing while the feature is switched off', () => {
    expect(subtitleTrack(CARD, 'en', false)).toBeNull();
  });
});

describe('subtitlesOn', () => {
  it('starts on outside German and off in German', () => {
    expect(subtitlesOn('en', fakeStorage())).toBe(true);
    expect(subtitlesOn('de', fakeStorage())).toBe(false);
    expect(subtitlesOn('en', null)).toBe(true);
    expect(subtitlesOn('de', null)).toBe(false);
  });

  it('follows the reader’s saved choice for that language', () => {
    expect(
      subtitlesOn('en', fakeStorage({ 'video:subtitles:en': 'off' })),
    ).toBe(false);
    expect(subtitlesOn('de', fakeStorage({ 'video:subtitles:de': 'on' }))).toBe(
      true,
    );
  });

  it('keeps each language’s choice to itself', () => {
    const storage = fakeStorage({ 'video:subtitles:de': 'on' });
    expect(subtitlesOn('en', storage)).toBe(true);
    const offInEnglish = fakeStorage({ 'video:subtitles:en': 'off' });
    expect(subtitlesOn('de', offInEnglish)).toBe(false);
  });

  it('ignores a value it did not write and blocked storage', () => {
    expect(subtitlesOn('en', fakeStorage({ 'video:subtitles:en': 'x' }))).toBe(
      true,
    );
    const blocked: StorageLike = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(subtitlesOn('de', blocked)).toBe(false);
    expect(() => saveSubtitlesChoice('de', true, blocked)).not.toThrow();
  });
});

describe('saveSubtitlesChoice', () => {
  it('writes the choice under the language’s own key', () => {
    const storage = fakeStorage();
    saveSubtitlesChoice('de', true, storage);
    saveSubtitlesChoice('en', false, storage);
    expect(storage.entries).toEqual({
      'video:subtitles:de': 'on',
      'video:subtitles:en': 'off',
    });
    expect(subtitlesOn('de', storage)).toBe(true);
    expect(subtitlesOn('en', storage)).toBe(false);
  });

  it('does nothing without storage', () => {
    expect(() => saveSubtitlesChoice('en', true, null)).not.toThrow();
  });
});
