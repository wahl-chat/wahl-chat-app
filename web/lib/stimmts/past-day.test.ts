import { describe, expect, it } from 'bun:test';
import { parseTag, pastDayHref } from './past-day';

describe('parseTag', () => {
  const tag = (search: string) => parseTag(search, 10, 40);

  it('ignores an address without a tag', () => {
    expect(tag('')).toEqual({ kind: 'none' });
  });

  it('opens a day before today', () => {
    expect(tag('?tag=4')).toEqual({ kind: 'past', number: 4 });
  });

  it("sends today's number back to today", () => {
    expect(tag('?tag=10')).toEqual({ kind: 'today' });
  });

  it('ignores a day still to come', () => {
    expect(tag('?tag=11')).toEqual({ kind: 'none' });
  });

  it('ignores anything that is not a day number', () => {
    for (const search of [
      '?tag=0',
      '?tag=-1',
      '?tag=abc',
      '?tag=3.5',
      '?tag=',
    ]) {
      expect(tag(search)).toEqual({ kind: 'none' });
    }
  });

  it('takes the first of two tags', () => {
    expect(tag('?tag=4&tag=5')).toEqual({ kind: 'past', number: 4 });
  });

  it('leaves the preview day parameter alone', () => {
    expect(tag('?day=4')).toEqual({ kind: 'none' });
  });

  it('opens every day once the run is over, and nothing after it', () => {
    expect(parseTag('?tag=40', 41, 40)).toEqual({ kind: 'past', number: 40 });
    expect(parseTag('?tag=41', 41, 40)).toEqual({ kind: 'none' });
  });
});

describe('pastDayHref', () => {
  it("is the day's own address", () => {
    expect(pastDayHref(4)).toBe('/stimmts?tag=4');
  });
});
