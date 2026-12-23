import { describe, expect, it } from 'bun:test';
import { FIXTURE_PUZZLES as PUZZLES } from './fixtures';
import { TANKRABATT_PUZZLE } from './fixtures';
import fixturesJson from './fixtures/puzzles.json';
import { puzzleSourceHash } from './translation';
import type { KeyPoint } from './types';
import type { Puzzle } from './types';
import {
  validatePollIds,
  validatePuzzle,
  validatePuzzleOrder,
  validateTranslations,
} from './validate';

// The parts of a puzzle the tests below tamper with, loosely typed on purpose:
// they feed deliberately broken data to the validator.
type RawPuzzle = {
  id: string;
  pollId?: unknown;
  title: string;
  voteDate: string;
  source: { url: string };
  parties: { partyId: string; answer: string }[];
  unaffiliated?: unknown;
  document?: Record<string, unknown>;
  keyPoints?: unknown;
  shortName?: unknown;
  topic?: unknown;
};

// A fresh copy per test, so a test can break one field without touching the rest.
function firstPuzzle(): RawPuzzle {
  return structuredClone(fixturesJson[0]) as RawPuzzle;
}

describe('validatePuzzle', () => {
  it('rejects an answer that does not match the vote counts', () => {
    const puzzle = firstPuzzle();
    puzzle.parties[1].answer = 'no'; // the SPD voted yes
    expect(() => validatePuzzle(puzzle)).toThrow('do not support');
  });

  it('rejects a party that was too divided for a single answer', () => {
    const puzzle = firstPuzzle();
    Object.assign(puzzle.parties[1], { yes: 60, no: 40, abstain: 0 });
    expect(() => validatePuzzle(puzzle)).toThrow('do not support');
  });

  it('rejects a party that cast no votes', () => {
    const puzzle = firstPuzzle();
    Object.assign(puzzle.parties[0], { yes: 0, no: 0, abstain: 0 });
    expect(() => validatePuzzle(puzzle)).toThrow('no votes were cast');
  });

  it('requires exactly the five Fraktionen, in seating order', () => {
    const twice = firstPuzzle();
    twice.parties[1].partyId = twice.parties[0].partyId;
    expect(() => validatePuzzle(twice)).toThrow('in that order');

    const missing = firstPuzzle();
    missing.parties.pop();
    expect(() => validatePuzzle(missing)).toThrow('in that order');

    const swapped = firstPuzzle();
    swapped.parties.reverse();
    expect(() => validatePuzzle(swapped)).toThrow('in that order');

    const outside = firstPuzzle();
    outside.parties[0].partyId = 'fdp';
    expect(() => validatePuzzle(outside)).toThrow('in that order');
  });

  it('rejects source links that are not http(s)', () => {
    const puzzle = firstPuzzle();
    puzzle.source.url = 'javascript:alert(1)';
    expect(() => validatePuzzle(puzzle)).toThrow('http(s) url');
  });

  it('rejects an impossible date', () => {
    const badDate = firstPuzzle();
    badDate.voteDate = '2026-13-45';
    expect(() => validatePuzzle(badDate)).toThrow('voteDate');
  });

  it('rejects a topic word with no feed topic, so it keeps its dot', () => {
    const puzzle = firstPuzzle();
    puzzle.topic = 'Raumfahrt';
    expect(() => validatePuzzle(puzzle)).toThrow('topic.ts');
  });

  it('names the offending puzzle in the error', () => {
    const puzzle = firstPuzzle();
    puzzle.title = '';
    expect(() => validatePuzzle(puzzle)).toThrow(puzzle.id);
  });
});

describe('validatePuzzle: the bill document', () => {
  // The first fixture puzzle carries a verified Drucksache.
  function withDocument(): RawPuzzle & { document: Record<string, unknown> } {
    const puzzle = firstPuzzle();
    if (!puzzle.document) {
      throw new Error('the first fixture puzzle should have a document');
    }
    return puzzle as RawPuzzle & { document: Record<string, unknown> };
  }

  it('reads the Drucksache with the version voted on', () => {
    const puzzle = validatePuzzle(withDocument());
    expect(puzzle.document).toMatchObject({
      type: 'Gesetzentwurf',
      number: '21/6278',
      date: '2026-06-08',
      initiator: 'der Bundesregierung',
      votedIn: { number: '21/7009' },
    });
    expect(puzzle.unaffiliated).toBe(3);
  });

  it('leaves the document out when the puzzle has none', () => {
    const puzzle = firstPuzzle();
    puzzle.document = undefined;
    expect(validatePuzzle(puzzle).document).toBeUndefined();
  });

  it('accepts a Fraktion with the members who signed instead of an initiator', () => {
    const puzzle = withDocument();
    puzzle.document.initiator = undefined;
    puzzle.document.fraktion = 'der AfD';
    puzzle.document.members = ['Tobias Matthias Peterka', 'Fabian Jacobi'];
    expect(validatePuzzle(puzzle).document).toMatchObject({
      fraktion: 'der AfD',
      members: ['Tobias Matthias Peterka', 'Fabian Jacobi'],
    });
  });

  it('accepts the number who signed, but never fewer than are named', () => {
    const puzzle = withDocument();
    puzzle.document.initiator = undefined;
    puzzle.document.fraktion = 'der AfD';
    puzzle.document.members = ['Tobias Matthias Peterka', 'Fabian Jacobi'];
    puzzle.document.memberCount = 14;
    expect(validatePuzzle(puzzle).document).toMatchObject({ memberCount: 14 });

    puzzle.document.memberCount = 1;
    expect(() => validatePuzzle(puzzle)).toThrow('"memberCount"');
  });

  it('needs exactly one way of naming who submitted it', () => {
    const neither = withDocument();
    neither.document.initiator = undefined;
    expect(() => validatePuzzle(neither)).toThrow('either an "initiator"');

    const both = withDocument();
    both.document.fraktion = 'der AfD';
    both.document.members = ['Fabian Jacobi'];
    expect(() => validatePuzzle(both)).toThrow('either an "initiator"');

    const noMembers = withDocument();
    noMembers.document.initiator = undefined;
    noMembers.document.fraktion = 'der AfD';
    noMembers.document.members = [];
    expect(() => validatePuzzle(noMembers)).toThrow('"members"');
  });

  it('rejects a malformed Drucksache number, date or link', () => {
    const badNumber = withDocument();
    badNumber.document.number = '6278';
    expect(() => validatePuzzle(badNumber)).toThrow('Drucksache number');

    const badVotedIn = withDocument();
    badVotedIn.document.votedIn = {
      label: 'x',
      number: '21-7009',
      url: 'https://example.org',
    };
    expect(() => validatePuzzle(badVotedIn)).toThrow('Drucksache number');

    const badDate = withDocument();
    badDate.document.date = '08.06.2026';
    expect(() => validatePuzzle(badDate)).toThrow('"date"');

    const badUrl = withDocument();
    badUrl.document.url = 'javascript:alert(1)';
    expect(() => validatePuzzle(badUrl)).toThrow('http(s) url');
  });

  it('requires the count of members without a Fraktion', () => {
    const missing = firstPuzzle();
    missing.unaffiliated = undefined;
    expect(() => validatePuzzle(missing)).toThrow('"unaffiliated"');

    const negative = firstPuzzle();
    negative.unaffiliated = -1;
    expect(() => validatePuzzle(negative)).toThrow('"unaffiliated"');
  });
});

describe('validatePuzzle: key points', () => {
  const KEY_POINTS: [KeyPoint, KeyPoint, KeyPoint] = [
    {
      text: 'Steuer auf Benzin und Diesel sinkt von Oktober bis Dezember 2026.',
      source: { document: '21/6278', page: 418 },
    },
    {
      text: 'Tanken kann bis zu rund 17 Cent pro Liter billiger werden.',
      source: { document: '21/6278', page: 428 },
    },
    {
      text: 'Der Bund nimmt rund 2,5 Milliarden Euro weniger Steuern ein.',
      source: { document: '21/7009', page: 4 },
    },
  ];

  function withKeyPoints(keyPoints: unknown): RawPuzzle {
    const puzzle = firstPuzzle();
    puzzle.keyPoints = keyPoints;
    return puzzle;
  }

  function withFirstPoint(point: unknown): RawPuzzle {
    return withKeyPoints([point, KEY_POINTS[1], KEY_POINTS[2]]);
  }

  function withFirstText(text: string): RawPuzzle {
    return withFirstPoint({ ...KEY_POINTS[0], text });
  }

  function withFirstSource(source: unknown): RawPuzzle {
    return withFirstPoint({ ...KEY_POINTS[0], source });
  }

  it('reads three sourced key points', () => {
    expect(validatePuzzle(withKeyPoints(KEY_POINTS)).keyPoints).toEqual(
      KEY_POINTS,
    );
  });

  it('leaves them out when the puzzle has none', () => {
    expect(validatePuzzle(firstPuzzle()).keyPoints).toBeUndefined();
  });

  it('needs exactly three', () => {
    expect(() => validatePuzzle(withKeyPoints(KEY_POINTS.slice(0, 2)))).toThrow(
      'exactly 3',
    );
    expect(() =>
      validatePuzzle(withKeyPoints([...KEY_POINTS, KEY_POINTS[0]])),
    ).toThrow('exactly 3');
    expect(() => validatePuzzle(withKeyPoints('Ein Satz.'))).toThrow(
      'exactly 3',
    );
    expect(() => validatePuzzle(withKeyPoints(null))).toThrow('exactly 3');
  });

  it('names the puzzle when a key point is a plain string', () => {
    expect(() => validatePuzzle(withFirstPoint('Ein Satz.'))).toThrow(
      `Puzzle "${firstPuzzle().id}": key point 1 must be an object`,
    );
  });

  it('rejects empty or non-text key point text', () => {
    expect(() => validatePuzzle(withFirstText(''))).toThrow('non-empty');
    expect(() => validatePuzzle(withFirstText('   '))).toThrow('non-empty');
    expect(() =>
      validatePuzzle(withFirstPoint({ ...KEY_POINTS[0], text: 17 })),
    ).toThrow('non-empty');
  });

  it('allows at most 12 words', () => {
    const twelve =
      'Eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf.';
    expect(validatePuzzle(withFirstText(twelve)).keyPoints?.[0].text).toBe(
      twelve,
    );
    expect(() => validatePuzzle(withFirstText(`${twelve} dreizehn`))).toThrow(
      '12 words',
    );
  });

  it('rejects asterisks, since nothing renders emphasis any more', () => {
    expect(() =>
      validatePuzzle(withFirstText('Es kostet **17 Cent** weniger.')),
    ).toThrow('"*"');
    expect(() => validatePuzzle(withFirstText('Es kostet 17* Cent.'))).toThrow(
      '"*"',
    );
  });

  it('rejects leading or trailing whitespace', () => {
    expect(() =>
      validatePuzzle(withFirstText(` ${KEY_POINTS[0].text}`)),
    ).toThrow('whitespace');
    expect(() =>
      validatePuzzle(withFirstText(`${KEY_POINTS[0].text}\n`)),
    ).toThrow('whitespace');
  });

  it('needs a source object', () => {
    expect(() => validatePuzzle(withFirstSource(undefined))).toThrow('source');
    expect(() => validatePuzzle(withFirstSource('21/6278 S. 4'))).toThrow(
      'source',
    );
  });

  it('needs a positive whole page number', () => {
    for (const page of [0, -3, 1.5, '4', undefined]) {
      expect(() =>
        validatePuzzle(withFirstSource({ document: '21/6278', page })),
      ).toThrow('page');
    }
  });

  it('needs a Drucksache number like 21/6278', () => {
    for (const document of [
      '6278',
      '21-6278',
      '21/',
      '21/123456',
      ' 21/6278',
    ]) {
      expect(() =>
        validatePuzzle(withFirstSource({ document, page: 4 })),
      ).toThrow('Drucksache');
    }
  });

  it('only cites the puzzle’s own document or the one voted on', () => {
    expect(() =>
      validatePuzzle(withFirstSource({ document: '21/1', page: 4 })),
    ).toThrow('21/6278');
    const votedIn = withKeyPoints([
      KEY_POINTS[0],
      KEY_POINTS[1],
      { ...KEY_POINTS[2], source: { document: '21/7009', page: 4 } },
    ]);
    expect(() => validatePuzzle(votedIn)).not.toThrow();
  });
});

describe('validatePuzzle: short name', () => {
  function withShortName(shortName: unknown): RawPuzzle {
    const puzzle = firstPuzzle();
    puzzle.shortName = shortName;
    return puzzle;
  }

  it('reads it', () => {
    expect(validatePuzzle(withShortName('Das Gebäudegesetz')).shortName).toBe(
      'Das Gebäudegesetz',
    );
  });

  it('is required, and names the puzzle when missing', () => {
    expect(() => validatePuzzle(withShortName(undefined))).toThrow(
      `Puzzle "${firstPuzzle().id}": "shortName"`,
    );
    expect(() => validatePuzzle(withShortName(''))).toThrow('"shortName"');
  });

  it('allows at most 22 characters', () => {
    const twentyTwo = 'Der Politikerparagraf!';
    expect(twentyTwo).toHaveLength(22);
    expect(validatePuzzle(withShortName(twentyTwo)).shortName).toBe(twentyTwo);
    expect(() => validatePuzzle(withShortName(`${twentyTwo}!`))).toThrow(
      '22 characters',
    );
  });

  it('starts with Der, Die or Das so it reads after "Heute: "', () => {
    for (const name of [
      'Der Tankrabatt',
      'Die Stromsteuer',
      'Das Tempolimit',
    ]) {
      expect(() => validatePuzzle(withShortName(name))).not.toThrow();
    }
    for (const name of ['Tankrabatt', 'Derby', 'Dies ist es']) {
      expect(() => validatePuzzle(withShortName(name))).toThrow('Der, Die');
    }
  });
});

describe('validatePuzzle: poll id', () => {
  it('rejects a puzzle without pollId', () => {
    const puzzle = firstPuzzle();
    puzzle.pollId = undefined;
    expect(() => validatePuzzle(puzzle)).toThrow('"pollId"');
  });

  it('rejects pollId 0, -1, 1.5 and "123"', () => {
    for (const bad of [0, -1, 1.5, '123']) {
      const puzzle = firstPuzzle();
      puzzle.pollId = bad;
      expect(() => validatePuzzle(puzzle)).toThrow('"pollId"');
    }
  });

  it('rejects two puzzles with the same pollId', () => {
    const [first, second] = PUZZLES;
    expect(() =>
      validatePollIds([first, { ...second, pollId: first.pollId }]),
    ).toThrow('pollId');
  });

  it('accepts the shipped puzzles, whose poll ids are all different', () => {
    expect(() => validatePollIds(PUZZLES)).not.toThrow();
  });
});

describe('validatePuzzleOrder', () => {
  it('rejects a puzzle id that does not exist', () => {
    expect(() =>
      validatePuzzleOrder({ puzzleIds: ['no-such-puzzle'] }, PUZZLES),
    ).toThrow('unknown puzzle id');
  });

  it('rejects the same puzzle scheduled twice', () => {
    const id = PUZZLES[0].id;
    expect(() => validatePuzzleOrder({ puzzleIds: [id, id] }, PUZZLES)).toThrow(
      'scheduled twice',
    );
  });

  it('rejects an empty schedule', () => {
    expect(() => validatePuzzleOrder({ puzzleIds: [] }, PUZZLES)).toThrow(
      'at least one',
    );
  });
});

describe('translations', () => {
  const ids = [TANKRABATT_PUZZLE.id];
  const english = TANKRABATT_PUZZLE.translations?.en;
  if (!english) {
    throw new Error('the Tankrabatt fixture needs its English translation');
  }
  // A changed translation, re-stamped as current so only the change counts.
  const withEnglish = (change: Partial<typeof english>): Puzzle => ({
    ...TANKRABATT_PUZZLE,
    translations: { en: { ...english, ...change } },
  });

  it('accepts the fixtures, whose translations are current', () => {
    expect(() =>
      validateTranslations(
        [...PUZZLES, TANKRABATT_PUZZLE],
        [...PUZZLES.map((puzzle) => puzzle.id), TANKRABATT_PUZZLE.id],
      ),
    ).not.toThrow();
  });

  it('requires an English translation for every scheduled puzzle', () => {
    const untranslated = { ...TANKRABATT_PUZZLE, translations: undefined };
    expect(() => validateTranslations([untranslated], ids)).toThrow(
      'Puzzle "tankrabatt-2026": is scheduled but has no "translations.en"',
    );
    // A puzzle that is not scheduled may wait for its translation.
    expect(() => validateTranslations([untranslated], [])).not.toThrow();
  });

  it('refuses a translation of German texts that have changed since', () => {
    const edited = { ...TANKRABATT_PUZZLE, briefing: 'Neu geschrieben.' };
    expect(() => validateTranslations([edited], ids)).toThrow(
      '"translations.en.sourceHash" does not match the German texts',
    );
  });

  it('requires the English short name to start with "The "', () => {
    expect(() =>
      validateTranslations([withEnglish({ shortName: 'Fuel tax cut' })], ids),
    ).toThrow('"translations.en.shortName" must start with "The "');
  });

  it('requires every German number in the English text', () => {
    expect(() =>
      validateTranslations(
        [withEnglish({ briefing: english.briefing.replace('14.04', '14') })],
        ids,
      ),
    ).toThrow(
      'Puzzle "tankrabatt-2026": "translations.en.briefing" is missing the number(s) 04',
    );
    expect(() =>
      validateTranslations(
        [
          withEnglish({
            keyPoints: [
              'Tax on petrol and diesel falls at the end of the year.',
              english.keyPoints?.[1] ?? '',
              english.keyPoints?.[2] ?? '',
            ],
          }),
        ],
        ids,
      ),
    ).toThrow('"translations.en.keyPoints[0]" is missing the number(s) 2026');
  });

  it('skips a language this build does not know', () => {
    // Puzzles are uploaded with a new language before every deployment
    // shows it; refusing it would break the game on the older build.
    const raw = structuredClone(fixturesJson[0]) as Record<string, unknown>;
    raw.translations = { fr: { title: 'x' } };
    expect(validatePuzzle(raw).translations).toEqual({});
  });

  it('requires as many key points as the German', () => {
    const withoutPoints = { ...english, keyPoints: undefined };
    const puzzle: Puzzle = {
      ...TANKRABATT_PUZZLE,
      translations: { en: withoutPoints },
    };
    expect(() => validateTranslations([puzzle], ids)).toThrow(
      '"translations.en.keyPoints" has 0 points, the German has 3',
    );
  });

  it('checks the shape when a puzzle is loaded', () => {
    const raw = structuredClone(fixturesJson[0]) as Record<string, unknown>;
    raw.translations = { en: { title: 'x' } };
    expect(() => validatePuzzle(raw)).toThrow(
      '"translations.en.shortName" must be a non-empty string',
    );
  });

  it('keeps a stale translation loadable: it is only ignored when shown', () => {
    const raw = structuredClone(fixturesJson[0]) as Record<string, unknown>;
    raw.briefing = 'Geändert.';
    const puzzle = validatePuzzle(raw);
    expect(puzzle.translations?.en?.sourceHash).not.toBe(
      puzzleSourceHash(puzzle),
    );
  });
});
