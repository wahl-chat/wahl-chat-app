import { describe, expect, it } from 'bun:test';
import { FIXTURE_PUZZLES } from '@/lib/stimmts/fixtures';
import { berlinHour, isFreshEdition, planStimmtsPush } from './schedule';

const content = {
  puzzles: FIXTURE_PUZZLES,
  puzzleIds: FIXTURE_PUZZLES.map((puzzle) => puzzle.id),
};

describe('berlinHour', () => {
  it('follows Berlin time in winter and summer', () => {
    // CET is UTC+1, CEST UTC+2: the two cron hours meet 8 o'clock once each.
    expect(berlinHour(new Date('2026-12-07T07:00:00Z'))).toBe(8);
    expect(berlinHour(new Date('2026-12-07T06:00:00Z'))).toBe(7);
    expect(berlinHour(new Date('2026-07-01T06:00:00Z'))).toBe(8);
    expect(berlinHour(new Date('2026-07-01T07:00:00Z'))).toBe(9);
  });
});

describe('planStimmtsPush', () => {
  const at8 = new Date('2026-12-07T07:00:00Z');
  const on = { enabled: true as const, launchDate: '2026-12-06' };

  it('sends day 2 at 8 o’clock', () => {
    const plan = planStimmtsPush({ status: on, content, now: at8 });
    expect(plan).toEqual({
      send: true,
      date: '2026-12-07',
      puzzle: FIXTURE_PUZZLES[1],
    });
  });

  it('waits for the hour unless forced', () => {
    const at7 = new Date('2026-12-07T06:00:00Z');
    expect(planStimmtsPush({ status: on, content, now: at7 }).send).toBe(false);
    expect(
      planStimmtsPush({ status: on, content, now: at7, force: true }).send,
    ).toBe(true);
  });

  it('sends nothing while the game is off, unreadable or between runs', () => {
    expect(
      planStimmtsPush({ status: { enabled: false }, content, now: at8 }).send,
    ).toBe(false);
    expect(planStimmtsPush({ status: on, content: null, now: at8 }).send).toBe(
      false,
    );
    expect(
      planStimmtsPush({
        status: { enabled: true, launchDate: '2026-12-10' },
        content,
        now: at8,
      }),
    ).toEqual({ send: false, reason: 'no puzzle today (not-started)' });
    expect(
      planStimmtsPush({
        status: { enabled: true, launchDate: '2026-11-01' },
        content,
        now: at8,
      }),
    ).toEqual({ send: false, reason: 'no puzzle today (finished)' });
  });
});

describe('isFreshEdition', () => {
  const now = new Date('2026-12-07T09:00:00Z');
  it('takes today and the two days before', () => {
    expect(isFreshEdition('2026-12-07', now)).toBe(true);
    expect(isFreshEdition('2026-12-05', now)).toBe(true);
    expect(isFreshEdition('2026-12-04', now)).toBe(false);
    expect(isFreshEdition('2026-12-08', now)).toBe(false);
  });
});
