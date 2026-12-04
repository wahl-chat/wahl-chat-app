import { describe, expect, it } from 'bun:test';
import {
  dayShareUrl,
  feedItemHref,
  itemShareUrl,
  landingDay,
  parseDayParam,
} from './share';

const params = (href: string) => new URL(href).searchParams;

describe('itemShareUrl', () => {
  it('keeps the selected parliaments and topics', () => {
    const url = params(
      itemShareUrl(
        'https://wahl.chat/?land=de,st&themen=health_care',
        'landtag_st_2026-07-10~v7',
        'DE-ST',
      ),
    );
    expect(url.get('land')).toBe('de,st');
    expect(url.get('themen')).toBe('health_care');
    expect(url.get('item')).toBe('landtag_st_2026-07-10~v7');
  });

  it("adds the item's parliament when the URL carries no selection", () => {
    const url = params(
      itemShareUrl('https://wahl.chat/', 'landtag_st_2026-07-10~v7', 'DE-ST'),
    );
    expect(url.get('land')).toBe('st');
  });

  it("adds the item's parliament to a selection without it", () => {
    const url = params(
      itemShareUrl(
        'https://wahl.chat/?land=st',
        'bundestag_2026-07-10~s1',
        'DE',
      ),
    );
    expect(url.get('land')).toBe('st,de');
  });

  it('replaces an item that is already open', () => {
    const url = params(
      itemShareUrl(
        'https://wahl.chat/?land=de&item=old',
        'bundestag_2026-07-10~s1',
        'DE',
      ),
    );
    expect(url.getAll('item')).toEqual(['bundestag_2026-07-10~s1']);
  });

  it('drops a shared day', () => {
    const url = params(
      itemShareUrl(
        'https://wahl.chat/?tag=2026-07-09&land=de',
        'bundestag_2026-07-10~s1',
        'DE',
      ),
    );
    expect(url.has('tag')).toBe(false);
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

describe('feedItemHref', () => {
  it('opens the feed on the item with its parliament selected', () => {
    expect(feedItemHref('bundestag_2026-07-10_v7', 'DE')).toBe(
      '/?item=bundestag_2026-07-10_v7&land=de',
    );
  });
});
