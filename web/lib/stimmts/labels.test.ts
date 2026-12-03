import { describe, expect, it } from 'bun:test';
import {
  feedDate,
  pastResultHeading,
  shortDay,
  shortFeedDate,
  voteDateShort,
  weekdayName,
  yesMeaning,
} from './labels';

describe('dates', () => {
  it('writes the card forms', () => {
    expect(shortDay('2026-11-01')).toBe('So 1.11.');
    expect(weekdayName('2026-07-10')).toBe('Freitag');
  });

  it('writes the feed header and short vote forms', () => {
    expect(feedDate('2026-11-15')).toBe('Sonntag, 15. November');
    expect(voteDateShort('2026-09-25')).toBe('25. September');
    expect(pastResultHeading('2026-11-15')).toBe('Ergebnis vom 15. November');
  });
});

describe('shortFeedDate', () => {
  it('abbreviates weekday and month, with a dot', () => {
    expect(shortFeedDate('2026-11-30')).toBe('Mo, 30. Nov.');
    expect(shortFeedDate('2026-12-01')).toBe('Di, 1. Dez.');
  });

  it('leaves May, June and July without a dot', () => {
    expect(shortFeedDate('2026-05-08')).toBe('Fr, 8. Mai');
    expect(shortFeedDate('2026-06-08')).toBe('Mo, 8. Juni');
    expect(shortFeedDate('2026-07-10')).toBe('Fr, 10. Juli');
  });
});

describe('yesMeaning', () => {
  it('drops the leading "Ja bedeutet:", which the key already says', () => {
    expect(
      yesMeaning(
        'Ja bedeutet: dem Gesetzentwurf der Bundesregierung zustimmen.',
      ),
    ).toBe('dem Gesetzentwurf der Bundesregierung zustimmen.');
    expect(yesMeaning('dem Antrag zustimmen.')).toBe('dem Antrag zustimmen.');
  });
});
