import { describe, expect, it } from 'bun:test';
import { FIXTURE_PUZZLES as PUZZLES } from './fixtures';
import { encodePeriod } from './period';
import {
  canonicalSharePath,
  parseShareParams,
  parseShareStyle,
  shareImagePath,
  shareTitleLines,
  shareTitleSize,
  sharedResultQuery,
} from './share-image';

describe('shareTitleSize', () => {
  it.each([
    ['Haushaltsgesetz 2026', 20, 30],
    ['Die Ukraine auch 2027 militärisch und humanitär unterstützen', 60, 24],
    [
      'Aussetzung des Familiennachzugs für subsidiär Schutzberechtigte und Umsetzung der EU-Asylreform in Deutschland',
      110,
      20,
    ],
  ] as const)('sizes %p (%i characters) at %i', (title, length, size) => {
    expect(title).toHaveLength(length);
    expect(shareTitleSize(title)).toBe(size);
  });

  it('steps down when one long word does not fit the line', () => {
    // Short, but "Emissionsobergrenzen" alone is too wide at 30.
    expect(shareTitleSize('Neue Emissionsobergrenzen')).toBe(24);
  });

  it.each(PUZZLES.map((puzzle) => [puzzle.title]))(
    'fits %p in three lines without breaking a word',
    (title) => {
      const lines = shareTitleLines(title, shareTitleSize(title));
      expect(lines).not.toBeNull();
      expect(lines).toBeLessThanOrEqual(3);
    },
  );
});

const PUZZLE_COUNT = 40;

const parse = (query: string) =>
  parseShareParams(new URLSearchParams(query), PUZZLE_COUNT, '2026-11-20');

describe('parseShareParams', () => {
  it('reads a shared result with its period', () => {
    const data = parse('f=square&n=4&s=4&d=2026-11-04&p=5x34');
    expect(data).toMatchObject({
      format: 'square',
      result: { number: 4, playDate: '2026-11-04', score: 4 },
    });
    expect(data?.result?.days?.map((day) => day.kind)).toEqual([
      'played',
      'missed',
      'played',
      'played',
    ]);
    expect(data?.result?.days?.map((day) => day.playDate)).toEqual([
      '2026-11-01',
      '2026-11-02',
      '2026-11-03',
      '2026-11-04',
    ]);
    expect(encodePeriod(data?.result?.days ?? [])).toBe('5x34');
  });

  it('reads the plain game link, which shows no day', () => {
    expect(parse('f=link')).toEqual({ format: 'link', locale: 'de' });
  });

  it('reads the language, German unless English is asked for', () => {
    expect(parse('f=link&l=en')?.locale).toBe('en');
    expect(parse('f=square&n=4&s=4&d=2026-11-04&l=en')?.locale).toBe('en');
    for (const value of ['de', 'fr', 'EN', '']) {
      expect(parse(`f=link&l=${value}`)?.locale).toBe('de');
    }
  });

  it('counts the period from its own first day after day 30', () => {
    const data = parse('f=story&n=32&s=5&d=2026-12-02&p=45');
    expect(data?.result?.days?.map((day) => day.number)).toEqual([31, 32]);
  });

  it.each([
    ['an unknown format', 'f=poster&n=1&s=3&d=2026-11-01'],
    ['an inherited property as the format', 'f=constructor'],
    ['a square without a result', 'f=square'],
    ['a missing number', 's=3&d=2026-11-01'],
    ['a number past the last puzzle', 'n=41&s=3&d=2026-11-01'],
    ['puzzle zero', 'n=0&s=3&d=2026-11-01'],
    ['a missing score', 'n=1&d=2026-11-01'],
    ['a score above five', 'n=1&s=6&d=2026-11-01'],
    ['a score that is not a number', 'n=1&s=vier&d=2026-11-01'],
    ['a missing day', 'n=1&s=3'],
    ['a day that does not exist', 'n=1&s=3&d=2026-02-31'],
    ['a day before any game ran', 'n=1&s=3&d=2025-12-31'],
    ['a day far in the future', 'n=1&s=3&d=9999-12-31'],
    ['a period of the wrong length', 'n=3&s=4&d=2026-11-03&p=44'],
    ['a period that ends on another score', 'n=2&s=4&d=2026-11-02&p=45'],
    ['a period with other characters', 'n=2&s=4&d=2026-11-02&p=4<'],
  ])('refuses %s', (_, query) => {
    expect(parse(query)).toBeNull();
  });
});

describe('share paths', () => {
  it('round-trips through parseShareParams', () => {
    const path = shareImagePath('story', {
      number: 3,
      score: 2,
      playDate: '2026-11-03',
      period: '4x2',
    });
    const query = path.slice(path.indexOf('?'));
    expect(parse(query)).toMatchObject({
      format: 'story',
      result: { number: 3, score: 2, playDate: '2026-11-03' },
    });
  });

  it('adds t only for a non-standard style', () => {
    const result = { number: 3, score: 2, playDate: '2026-11-03' };
    expect(shareImagePath('square', { ...result, style: 'nacht' })).toBe(
      '/stimmts/share?f=square&n=3&s=2&d=2026-11-03&t=nacht',
    );
    expect(shareImagePath('square', { ...result, style: 'standard' })).toBe(
      '/stimmts/share?f=square&n=3&s=2&d=2026-11-03',
    );
    expect(shareImagePath('square', result)).toBe(
      '/stimmts/share?f=square&n=3&s=2&d=2026-11-03',
    );
  });

  it('links the plain game card without a day', () => {
    expect(shareImagePath('link')).toBe('/stimmts/share?f=link');
  });

  it('adds l only for a language other than German', () => {
    const result = { number: 3, score: 2, playDate: '2026-11-03' };
    expect(shareImagePath('square', { ...result, style: 'nacht' }, 'en')).toBe(
      '/stimmts/share?f=square&n=3&s=2&d=2026-11-03&t=nacht&l=en',
    );
    expect(shareImagePath('link', undefined, 'en')).toBe(
      '/stimmts/share?f=link&l=en',
    );
    expect(shareImagePath('square', result, 'de')).toBe(
      '/stimmts/share?f=square&n=3&s=2&d=2026-11-03',
    );
  });

  it('puts a result in the link with its number, score and day only', () => {
    expect(
      sharedResultQuery({
        number: 10,
        score: 4,
        playDate: '2026-11-10',
        period: '4444444444',
      }),
    ).toBe('n=10&s=4&d=2026-11-10');
  });

  it('carries a chosen style in the link, so the preview draws it', () => {
    const result = { number: 10, score: 4, playDate: '2026-11-10' };
    expect(sharedResultQuery({ ...result, style: 'nacht' })).toBe(
      'n=10&s=4&d=2026-11-10&t=nacht',
    );
    expect(sharedResultQuery({ ...result, style: 'standard' })).toBe(
      'n=10&s=4&d=2026-11-10',
    );
  });
});

describe('parseShareStyle', () => {
  it('parseShareStyle accepts exact ids only', () => {
    expect(parseShareStyle('nacht')).toBe('nacht');
    expect(parseShareStyle('gold')).toBe('gold');
    for (const value of ['../x', 'GOLD', '', ' gold', 'gold ', null]) {
      expect(parseShareStyle(value)).toBe('standard');
    }
  });
});

describe('canonicalSharePath', () => {
  const canonical = (path: string) => {
    const data = parse(path.slice(path.indexOf('?')));
    return data && canonicalSharePath(data);
  };

  it("leaves the app's own share paths as they are", () => {
    for (const path of [
      shareImagePath('link'),
      shareImagePath('link', { number: 7, score: 3, playDate: '2026-11-07' }),
      shareImagePath('square', {
        number: 4,
        score: 4,
        playDate: '2026-11-04',
        period: '5x34',
      }),
      shareImagePath('story', {
        number: 32,
        score: 5,
        playDate: '2026-12-02',
        period: '45',
      }),
      shareImagePath('link', undefined, 'en'),
      shareImagePath(
        'square',
        { number: 4, score: 4, playDate: '2026-11-04', period: '5x34' },
        'en',
      ),
    ]) {
      expect(canonical(path)).toBe(path);
    }
  });

  it('keeps a non-standard style and drops a standard one', () => {
    const path = '/stimmts/share?f=square&n=2&s=4&d=2026-11-02&p=34';
    const styled = (query: string, style: 'nacht' | 'standard') => {
      const data = parse(query);
      return data && canonicalSharePath({ ...data, style });
    };
    expect(styled(path.slice(path.indexOf('?')), 'nacht')).toBe(
      `${path}&t=nacht`,
    );
    expect(styled(path.slice(path.indexOf('?')), 'standard')).toBe(path);
    // The plain game link has no sharer, so it never carries a style.
    expect(styled('?f=link', 'nacht')).toBe('/stimmts/share?f=link');
  });

  it('spells every other way of asking for the same image one way', () => {
    const path = '/stimmts/share?f=square&n=2&s=4&d=2026-11-02&p=34';
    for (const variant of [
      '?n=2&s=4&d=2026-11-02&p=34', // format left to its default
      '?d=2026-11-02&f=square&p=34&s=4&n=2', // another order
      '?f=square&n=2&s=4&d=2026-11-02&p=34&utm_source=x', // an extra one
      '?f=square&n=2&n=9&s=4&d=2026-11-02&p=34', // a repeated one
      '?f=square&n=2&s=4&d=2026-11-02&p=34&l=de', // German spelled out
      '?f=square&n=2&s=4&d=2026-11-02&p=34&l=xx', // an unknown language
    ]) {
      expect(canonical(variant)).toBe(path);
    }
    expect(canonical('?l=en&p=34&d=2026-11-02&s=4&n=2&f=square')).toBe(
      `${path}&l=en`,
    );
  });
});
