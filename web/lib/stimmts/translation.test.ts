import { describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import { FIXTURE_PUZZLES, TANKRABATT_PUZZLE } from './fixtures';
import { sha256Hex } from './sha256';
import {
  localizedContent,
  localizedPuzzle,
  puzzleProseLocale,
  puzzleSourceHash,
} from './translation';
import type { Puzzle } from './types';

describe('puzzleSourceHash', () => {
  // The Python translator writes the same hash; this vector is the contract
  // both sides are checked against.
  it('matches the fixed vector', () => {
    const puzzle = {
      ...TANKRABATT_PUZZLE,
      title: 'Der Tankrabatt',
      shortName: 'Der Tankrabatt',
      briefing: 'Ä',
      keyPoints: undefined,
      yesMeans: 'Ja',
    } satisfies Puzzle;
    expect(puzzleSourceHash(puzzle)).toBe(
      'f95e4c30e9a9aeeab3f84bea3d39fd6656ec4bfd8392bfe6eb9a5f2a307080dd',
    );
  });

  it('hashes the key point texts, not their sources', () => {
    const keyPoints = TANKRABATT_PUZZLE.keyPoints;
    if (!keyPoints) {
      throw new Error('the Tankrabatt fixture needs its key points');
    }
    const [first, second, third] = keyPoints;
    const moved = {
      ...TANKRABATT_PUZZLE,
      keyPoints: [
        { ...first, source: { document: '21/1', page: 1 } },
        second,
        third,
      ],
    } satisfies Puzzle;
    expect(puzzleSourceHash(moved)).toBe(puzzleSourceHash(TANKRABATT_PUZZLE));
    expect(
      puzzleSourceHash({ ...TANKRABATT_PUZZLE, briefing: 'Neu.' }),
    ).not.toBe(puzzleSourceHash(TANKRABATT_PUZZLE));
  });
});

describe('sha256Hex', () => {
  it('agrees with node:crypto, across block boundaries and non-ASCII text', () => {
    for (const text of [
      '',
      'abc',
      'a'.repeat(55),
      'a'.repeat(64),
      'ü€₂'.repeat(300),
    ]) {
      expect(sha256Hex(text)).toBe(
        createHash('sha256').update(text, 'utf8').digest('hex'),
      );
    }
  });
});

describe('localizedPuzzle', () => {
  it('swaps in the current English prose and keeps the facts', () => {
    const english = localizedPuzzle(TANKRABATT_PUZZLE, 'en');
    expect(english.title).toBe('Fuel tax cut for petrol and diesel');
    expect(english.shortName).toBe('The fuel tax cut');
    expect(english.yesMeans).toStartWith('Yes means:');
    expect(english.keyPoints?.map((point) => point.text)[1]).toBe(
      'Filling up can become up to around 17 cents per litre cheaper.',
    );
    expect(english.keyPoints?.map((point) => point.source)).toEqual(
      TANKRABATT_PUZZLE.keyPoints?.map((point) => point.source),
    );
    expect(english.document).toEqual(TANKRABATT_PUZZLE.document);
    expect(english.parties).toBe(TANKRABATT_PUZZLE.parties);
    expect(english.id).toBe(TANKRABATT_PUZZLE.id);
    expect(puzzleProseLocale(english)).toBe('en');
  });

  it('keeps German for German readers', () => {
    expect(localizedPuzzle(TANKRABATT_PUZZLE, 'de')).toBe(TANKRABATT_PUZZLE);
    expect(puzzleProseLocale(TANKRABATT_PUZZLE)).toBe('de');
  });

  it('falls back to German when the German changed since the translation', () => {
    const edited = { ...TANKRABATT_PUZZLE, title: 'Tankrabatt 2026' };
    const shown = localizedPuzzle(edited, 'en');
    expect(shown).toBe(edited);
    expect(puzzleProseLocale(shown)).toBe('de');
  });

  it('falls back to German without a translation', () => {
    const untranslated = { ...TANKRABATT_PUZZLE, translations: undefined };
    expect(localizedPuzzle(untranslated, 'en').title).toBe(
      'Tankrabatt für Benzin und Diesel',
    );
  });
});

describe('localizedContent', () => {
  it('translates every puzzle and keeps the running order', () => {
    const content = {
      puzzles: FIXTURE_PUZZLES,
      puzzleIds: FIXTURE_PUZZLES.map((puzzle) => puzzle.id),
    };
    const english = localizedContent(content, 'en');
    expect(english.puzzleIds).toBe(content.puzzleIds);
    expect(english.puzzles.map((puzzle) => puzzle.shortName)).toEqual([
      'The buildings act',
      'The Ukraine motion',
      'The emission limits',
    ]);
    expect(localizedContent(content, 'de')).toBe(content);
  });
});
