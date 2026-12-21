import { afterEach, describe, expect, it } from 'bun:test';
import type { StorageLike } from '@/lib/browser-storage';
import {
  DAILY_STATES,
  readSelection,
  splitSelection,
  storeSaved,
  storeStates,
} from './region';

function fakeStorage(): StorageLike {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
  };
}

function stored(states: string[], saved: string[]): StorageLike {
  const storage = fakeStorage();
  storeStates(storage, states);
  storeSaved(storage, saved);
  return storage;
}

describe('Länder saved for later', () => {
  afterEach(() => {
    DAILY_STATES.BY = {};
  });

  it('stay apart from what the feed shows', () => {
    expect(splitSelection(['BY', 'DE', 'BW'])).toEqual({
      states: ['DE'],
      saved: ['BW', 'BY'],
    });
  });

  it('come back from storage, and unknown codes drop out', () => {
    expect(readSelection(stored(['DE'], ['BY', 'XX']))).toEqual({
      states: ['DE'],
      saved: ['BY'],
    });
  });

  it('are none without storage, or on a first visit', () => {
    const none = { states: ['DE'], saved: [] };
    expect(readSelection(null)).toEqual(none);
    expect(readSelection(fakeStorage())).toEqual(none);
  });

  it('join the feed once their Landtag is covered', () => {
    const storage = stored(['DE'], ['BY']);
    DAILY_STATES.BY = { parliament: 'landtag_st' };
    const joined = { states: ['DE', 'BY'], saved: [] };
    expect(readSelection(storage)).toEqual(joined);
    // A visit through a link shows the link's parliaments and then stores
    // the saved Länder alone; the Land must be in the stored choice by then.
    storeSaved(storage, []);
    expect(readSelection(storage)).toEqual(joined);
  });
});
