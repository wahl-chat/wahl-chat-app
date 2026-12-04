import { describe, expect, it } from 'bun:test';
import { dayShareUrl, itemShareUrl, landingDay, parseDayParam } from './share';

const params = (href: string) => new URL(href).searchParams;

describe('itemShareUrl', () => {
  it("is the item's own page, without the view around it", () => {
    expect(
      itemShareUrl(
        'https://wahl.chat/news/bundestag_2026-07-10_v7?land=de,st&themen=health_care',
        'bundestag_2026-07-10_v7',
      ),
    ).toBe('https://wahl.chat/news/bundestag_2026-07-10_v7');
  });

  it('keeps the language and the deployment it was shared from', () => {
    expect(
      itemShareUrl(
        'https://dev.wahl.chat/en?tag=2026-07-09',
        'bundestag_2026-07-10_v7',
      ),
    ).toBe('https://dev.wahl.chat/en/news/bundestag_2026-07-10_v7');
  });
});

describe('dayShareUrl', () => {
  it('names the day and its parliament', () => {
    const url = params(dayShareUrl('https://wahl.chat/', '2026-11-26', 'DE'));
    expect(url.get('tag')).toBe('2026-11-26');
    expect(url.get('land')).toBe('de');
  });

  it('keeps the filter and drops an open item', () => {
    const url = params(
      dayShareUrl(
        'https://wahl.chat/en?themen=health_care&item=x',
        '2026-11-26',
        'DE',
      ),
    );
    expect(url.get('themen')).toBe('health_care');
    expect(url.has('item')).toBe(false);
  });
});

describe('parseDayParam', () => {
  it('accepts a day', () => {
    expect(parseDayParam('2026-11-26')).toBe('2026-11-26');
  });

  it('refuses anything else', () => {
    expect(parseDayParam('26.11.2026')).toBeUndefined();
    expect(parseDayParam(['2026-11-26'])).toBeUndefined();
    expect(parseDayParam(undefined)).toBeUndefined();
  });
});

describe('landingDay', () => {
  const dates = ['2026-11-27', '2026-11-26', '2026-11-13'];

  it('is the day itself when the feed has it', () => {
    expect(landingDay('2026-11-26', dates)).toBe('2026-11-26');
  });

  it('falls back to the closest day before it', () => {
    expect(landingDay('2026-11-20', dates)).toBe('2026-11-13');
  });

  it('is the oldest day for a day before the feed began', () => {
    expect(landingDay('2026-01-01', dates)).toBe('2026-11-13');
  });

  it('is nothing without any days', () => {
    expect(landingDay('2026-11-26', [])).toBeUndefined();
  });
});
