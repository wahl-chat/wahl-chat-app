import { describe, expect, it } from 'bun:test';
import {
  answerLabel,
  feedDate,
  formatDate,
  fullDate,
  pastResultHeading,
  shortDay,
  shortFeedDate,
  voteDateShort,
  weekdayName,
  yesMeaning,
} from './labels';

describe('dates', () => {
  it('writes the card forms', () => {
    expect(shortDay('2026-11-01', 'de')).toBe('So 1.11.');
    expect(weekdayName('2026-07-10', 'de')).toBe('Freitag');
  });

  it('writes the feed header and short vote forms', () => {
    expect(feedDate('2026-11-15', 'de')).toBe('Sonntag, 15. November');
    expect(voteDateShort('2026-09-25', 'de')).toBe('25. September');
    expect(formatDate('2026-07-10', 'de')).toBe('10. Juli 2026');
    expect(fullDate('2026-11-15', 'de')).toBe('Sonntag, 15. November 2026');
    expect(pastResultHeading('2026-11-15', 'de')).toBe(
      'Ergebnis vom 15. November',
    );
  });

  it('writes them in English too', () => {
    expect(shortDay('2026-11-01', 'en')).toBe('Sun 1/11');
    expect(feedDate('2026-11-15', 'en')).toBe('Sunday 15 November');
    expect(voteDateShort('2026-09-25', 'en')).toBe('25 September');
    expect(formatDate('2026-07-10', 'en')).toBe('10 July 2026');
    expect(pastResultHeading('2026-11-15', 'en')).toBe(
      'Result for 15 November',
    );
  });
});

describe('shortFeedDate', () => {
  it('abbreviates weekday and month', () => {
    expect(shortFeedDate('2026-11-30', 'de')).toBe('Mo, 30. Nov.');
    expect(shortFeedDate('2026-12-01', 'de')).toBe('Di, 1. Dez.');
    expect(shortFeedDate('2026-11-30', 'en')).toBe('Mon, 30 Nov');
  });

  it('leaves May, June and July without a dot', () => {
    expect(shortFeedDate('2026-05-08', 'de')).toBe('Fr, 8. Mai');
    expect(shortFeedDate('2026-06-08', 'de')).toBe('Mo, 8. Juni');
    expect(shortFeedDate('2026-07-10', 'de')).toBe('Fr, 10. Juli');
  });
});

describe('answerLabel', () => {
  it('names the answer in the reader’s language', () => {
    expect(answerLabel('abstain', 'de')).toBe('Enthaltung');
    expect(answerLabel('abstain', 'en')).toBe('Abstained');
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

  it('drops the English "Yes means:" as well', () => {
    expect(yesMeaning('Yes means: approve the bill.')).toBe(
      'approve the bill.',
    );
  });
});
