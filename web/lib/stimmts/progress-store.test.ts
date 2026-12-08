import { describe, expect, it } from 'bun:test';
import type { StorageLike } from '@/lib/browser-storage';
import { FIXTURE_PUZZLES as PUZZLES } from './fixtures';
import { getGame } from './progress';
import { STORAGE_KEY, createProgressStore } from './progress-store';

const puzzle = PUZZLES[0];
const TODAY = '2026-11-01';

// An in-memory stand-in for localStorage, so the tests need no browser.
function fakeStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  const storage: StorageLike = {
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
  return { storage, data };
}

describe('createProgressStore', () => {
  it('starts empty and unhydrated, then loads what was saved', () => {
    const { storage } = fakeStorage();
    const first = createProgressStore(storage);
    expect(first.getState().hydrated).toBe(false);

    first.getState().hydrate();
    first.getState().answer(puzzle, 'linke', 'no', TODAY);

    // A new store on the same storage is a page reload.
    const reloaded = createProgressStore(storage);
    expect(reloaded.getState().progress.games).toEqual({});
    reloaded.getState().hydrate();
    expect(getGame(reloaded.getState().progress, puzzle.id).guesses).toEqual({
      linke: 'no',
    });
    expect(reloaded.getState().hydrated).toBe(true);
  });

  it('saves the moment an answer is given', () => {
    const { storage, data } = fakeStorage();
    const store = createProgressStore(storage);
    store.getState().hydrate();
    store.getState().answer(puzzle, 'linke', 'no', TODAY);
    expect(JSON.parse(data[STORAGE_KEY]).games[puzzle.id].guesses).toEqual({
      linke: 'no',
    });
  });

  it('does not overwrite saved progress when answered before hydrating', () => {
    const { storage } = fakeStorage();
    const early = createProgressStore(storage);
    early.getState().answer(puzzle, 'linke', 'no', TODAY);

    const later = createProgressStore(storage);
    later.getState().answer(puzzle, 'spd', 'yes', TODAY);
    expect(getGame(later.getState().progress, puzzle.id).guesses).toEqual({
      linke: 'no',
      spd: 'yes',
    });
  });

  it('lets a guess be changed after a reload while the game is open', () => {
    const { storage } = fakeStorage();
    const store = createProgressStore(storage);
    store.getState().answer(puzzle, 'linke', 'no', TODAY);

    const reloaded = createProgressStore(storage);
    reloaded.getState().answer(puzzle, 'linke', 'yes', TODAY);
    expect(getGame(reloaded.getState().progress, puzzle.id).guesses.linke).toBe(
      'yes',
    );
  });

  it('keeps a revealed game final across a reload', () => {
    const { storage } = fakeStorage();
    const store = createProgressStore(storage);
    for (const party of puzzle.parties) {
      store.getState().answer(puzzle, party.partyId, 'no', TODAY);
    }
    store.getState().finish(puzzle, TODAY);

    const reloaded = createProgressStore(storage);
    reloaded.getState().answer(puzzle, 'linke', 'yes', TODAY);
    expect(getGame(reloaded.getState().progress, puzzle.id).guesses.linke).toBe(
      'no',
    );
  });

  it('starts fresh instead of crashing on corrupt saved data', () => {
    const { storage } = fakeStorage({ [STORAGE_KEY]: '{not json' });
    const store = createProgressStore(storage);
    store.getState().hydrate();
    expect(store.getState().progress.games).toEqual({});
    expect(store.getState().hydrated).toBe(true);
  });

  it('still works in memory when there is no storage at all', () => {
    const store = createProgressStore(null);
    store.getState().answer(puzzle, 'linke', 'no', TODAY);
    expect(getGame(store.getState().progress, puzzle.id).guesses.linke).toBe(
      'no',
    );
  });

  it('survives storage that refuses to write', () => {
    const storage: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const store = createProgressStore(storage);
    expect(() =>
      store.getState().answer(puzzle, 'linke', 'no', TODAY),
    ).not.toThrow();
    expect(getGame(store.getState().progress, puzzle.id).guesses.linke).toBe(
      'no',
    );
  });
});

describe('casting the Stimmkarte', () => {
  const finish = (store: ReturnType<typeof createProgressStore>) => {
    for (const party of puzzle.parties) {
      store.getState().answer(puzzle, party.partyId, 'yes', TODAY);
    }
    store.getState().finish(puzzle, TODAY);
  };

  it('keeps the card in the urn across a reload', () => {
    const { storage } = fakeStorage();
    const store = createProgressStore(storage);
    finish(store);
    store.getState().cast(puzzle.id);

    const reloaded = createProgressStore(storage);
    reloaded.getState().hydrate();
    expect(getGame(reloaded.getState().progress, puzzle.id).cast).toBe(true);
  });

  it('keeps the other days when a preview resets one puzzle', () => {
    const { storage } = fakeStorage();
    const store = createProgressStore(storage);
    finish(store);
    store.getState().answer(PUZZLES[1], 'linke', 'no', '2026-11-02');

    store.getState().resetGame(PUZZLES[1].id);
    const reloaded = createProgressStore(storage);
    reloaded.getState().hydrate();
    const { progress } = reloaded.getState();
    expect(getGame(progress, PUZZLES[1].id).guesses).toEqual({});
    expect(getGame(progress, puzzle.id).finishedOn).toBe(TODAY);
  });
});

describe('an older copy of the page', () => {
  const finish = (
    store: ReturnType<typeof createProgressStore>,
    answer: 'yes' | 'no',
  ) => {
    for (const party of puzzle.parties) {
      store.getState().answer(puzzle, party.partyId, answer, TODAY);
    }
    store.getState().finish(puzzle, TODAY);
  };

  // A tab left open, or a page the browser restores on "back", still holds
  // the progress from before the game was played.
  it('cannot change answers given since in a newer copy', () => {
    const { storage } = fakeStorage();
    const older = createProgressStore(storage);
    older.getState().hydrate();

    const newer = createProgressStore(storage);
    finish(newer, 'no');

    finish(older, 'yes');
    const reloaded = createProgressStore(storage);
    reloaded.getState().hydrate();
    const { guesses } = getGame(reloaded.getState().progress, puzzle.id);
    expect(Object.values(guesses).every((answer) => answer === 'no')).toBe(
      true,
    );
    // The older copy now shows the real, finished game too.
    expect(getGame(older.getState().progress, puzzle.id).finishedOn).toBe(
      TODAY,
    );
  });

  it('catches up on refresh, without anything being answered', () => {
    const { storage } = fakeStorage();
    const older = createProgressStore(storage);
    older.getState().hydrate();
    finish(createProgressStore(storage), 'no');

    older.getState().refresh();
    expect(getGame(older.getState().progress, puzzle.id).finishedOn).toBe(
      TODAY,
    );
  });

  it('keeps what this visit played when the storage could not save it', () => {
    const storage: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const store = createProgressStore(storage);
    store.getState().answer(puzzle, 'linke', 'no', TODAY);
    store.getState().answer(puzzle, 'spd', 'yes', TODAY);
    expect(getGame(store.getState().progress, puzzle.id).guesses).toEqual({
      linke: 'no',
      spd: 'yes',
    });
  });
});

describe('saves from another version', () => {
  it('never overwrites a save from a newer version of the game', () => {
    const newer = JSON.stringify({ version: 2, games: { x: 'new shape' } });
    const { storage, data } = fakeStorage({ [STORAGE_KEY]: newer });
    const store = createProgressStore(storage);
    store.getState().hydrate();
    store.getState().answer(puzzle, 'linke', 'no', TODAY);

    // This page still plays (its answer counts for this visit) ...
    expect(getGame(store.getState().progress, puzzle.id).guesses).toEqual({
      linke: 'no',
    });
    // ... but leaves the newer save as it was.
    expect(data[STORAGE_KEY]).toBe(newer);
  });

  it('replaces a save it cannot read at all', () => {
    const { storage, data } = fakeStorage({ [STORAGE_KEY]: '{not json' });
    const store = createProgressStore(storage);
    store.getState().hydrate();
    store.getState().answer(puzzle, 'linke', 'no', TODAY);
    expect(JSON.parse(data[STORAGE_KEY]).games[puzzle.id].guesses).toEqual({
      linke: 'no',
    });
  });
});

describe('finishedHere', () => {
  const answerAll = (store: ReturnType<typeof createProgressStore>) => {
    for (const party of puzzle.parties) {
      store.getState().answer(puzzle, party.partyId, 'yes', TODAY);
    }
  };

  it('finish adds the puzzle to finishedHere and saves', () => {
    const { storage, data } = fakeStorage();
    const store = createProgressStore(storage);
    store.getState().hydrate();
    answerAll(store);
    // Every party answered is the review, not yet the end of the game.
    expect(store.getState().finishedHere).toEqual([]);
    expect(JSON.parse(data[STORAGE_KEY]).games[puzzle.id].finishedOn).toBe(
      null,
    );

    expect(store.getState().finish(puzzle, TODAY)).toBe(true);
    expect(store.getState().finishedHere).toEqual([puzzle.id]);
    expect(JSON.parse(data[STORAGE_KEY]).games[puzzle.id].finishedOn).toBe(
      TODAY,
    );
    // A second "Auflösen" lists it once, and finishes nothing.
    expect(store.getState().finish(puzzle, TODAY)).toBe(false);
    expect(store.getState().finishedHere).toEqual([puzzle.id]);
  });

  it('does not finish a game that still lacks a guess', () => {
    const store = createProgressStore(fakeStorage().storage);
    store.getState().answer(puzzle, 'linke', 'yes', TODAY);
    expect(store.getState().finish(puzzle, TODAY)).toBe(false);
    expect(getGame(store.getState().progress, puzzle.id).finishedOn).toBeNull();
    expect(store.getState().finishedHere).toEqual([]);
  });

  it('leaves out a puzzle finished in another tab', () => {
    const { storage } = fakeStorage();
    const here = createProgressStore(storage);
    const otherTab = createProgressStore(storage);
    here.getState().hydrate();
    otherTab.getState().hydrate();
    answerAll(otherTab);
    otherTab.getState().finish(puzzle, TODAY);

    here.getState().refresh();
    expect(getGame(here.getState().progress, puzzle.id).finishedOn).toBe(TODAY);
    expect(here.getState().finishedHere).toEqual([]);
  });
});
