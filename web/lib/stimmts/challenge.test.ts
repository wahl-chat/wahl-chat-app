import { describe, expect, it } from 'bun:test';
import { isSharedLink, shareChallenge } from './challenge';

const TODAY = '2026-11-19';
const PUZZLE_COUNT = 30;
const challenge = (search: string, playedToday = false) =>
  shareChallenge({
    search,
    puzzleCount: PUZZLE_COUNT,
    today: TODAY,
    playedToday,
    locale: 'de',
  });

describe('shareChallenge', () => {
  it('challenges in the reader’s language', () => {
    const shared = {
      search: '?n=5&s=4&d=2026-11-19',
      puzzleCount: PUZZLE_COUNT,
      today: TODAY,
      playedToday: false,
    };
    expect(shareChallenge({ ...shared, locale: 'en' })?.text).toBe(
      'Can you beat 4/5?',
    );
  });

  it('challenges the friend to beat the shared score', () => {
    expect(challenge('?n=5&s=4&d=2026-11-19')).toEqual({
      score: 4,
      text: 'Schaffst du mehr als 4/5?',
    });
    expect(challenge('?n=5&s=0&d=2026-11-19')).toEqual({
      score: 0,
      text: 'Schaffst du mehr als 0/5?',
    });
  });

  it('asks to match a perfect score, which cannot be beaten', () => {
    expect(challenge('?n=5&s=5&d=2026-11-19')).toEqual({
      score: 5,
      text: 'Schaffst du auch 5/5?',
    });
  });

  it('reads a link that carries a style, valid or not', () => {
    const expected = { score: 4, text: 'Schaffst du mehr als 4/5?' };
    expect(challenge('?n=5&s=4&d=2026-11-19&t=nacht')).toEqual(expected);
    expect(challenge('?n=5&s=4&d=2026-11-19&t=GOLD')).toEqual(expected);
  });

  it('stays quiet for another day, which is a different puzzle', () => {
    expect(challenge('?n=5&s=4&d=2026-11-18')).toBeNull();
  });

  it('refuses a score out of range', () => {
    expect(challenge('?n=5&s=9&d=2026-11-19')).toBeNull();
  });

  it('stays quiet once the visitor has played today', () => {
    expect(challenge('?n=5&s=4&d=2026-11-19', true)).toBeNull();
  });

  it('stays quiet without a shared result', () => {
    expect(challenge('')).toBeNull();
    expect(challenge('?f=link')).toBeNull();
  });
});

describe('isSharedLink', () => {
  const shared = (search: string) => isSharedLink(search, TODAY, PUZZLE_COUNT);

  it('counts a valid link from today', () => {
    expect(shared('?n=5&s=4&d=2026-11-19')).toBe(true);
  });

  it('counts a valid link from an earlier day, which shows no banner', () => {
    expect(shared('?n=5&s=4&d=2026-11-18')).toBe(true);
    expect(challenge('?n=5&s=4&d=2026-11-18')).toBeNull();
  });

  it('does not count a link that is missing or invalid', () => {
    expect(shared('')).toBe(false);
    expect(shared('?n=5&s=9&d=2026-11-19')).toBe(false);
    expect(shared('?n=5&s=4&d=nope')).toBe(false);
  });
});
