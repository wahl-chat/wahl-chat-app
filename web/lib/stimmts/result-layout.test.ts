import { describe, expect, it } from 'bun:test';
import { resultSections } from './result-layout';

describe('resultSections', () => {
  it('shows the score row only once the card is cast', () => {
    const base = {
      chatEnabled: false,
      chatAnswersLive: false,
      preview: false,
      past: false,
      missed: false,
    };
    expect(resultSections({ ...base, cast: false }).scoreRow).toBe(false);
    expect(resultSections({ ...base, cast: true }).scoreRow).toBe(true);
  });

  it('shows the chat card outside preview only when the switch and the answers agree', () => {
    const chat = (
      chatEnabled: boolean,
      chatAnswersLive: boolean,
      preview: boolean,
    ) =>
      resultSections({
        cast: true,
        chatEnabled,
        chatAnswersLive,
        preview,
        past: false,
        missed: false,
      }).chatCard;
    expect(chat(false, false, false)).toBe(false);
    expect(chat(true, false, false)).toBe(false);
    expect(chat(false, true, false)).toBe(false);
    expect(chat(true, true, false)).toBe(true);
  });

  it('shows the chat card in preview whatever the switches say', () => {
    expect(
      resultSections({
        cast: true,
        chatEnabled: false,
        chatAnswersLive: false,
        preview: true,
        past: false,
        missed: false,
      }).chatCard,
    ).toBe(true);
  });

  it('shows the urn, the share button and the score row on today only', () => {
    const base = {
      cast: true,
      chatEnabled: false,
      chatAnswersLive: false,
      preview: false,
      missed: false,
    };
    expect(resultSections({ ...base, past: true })).toMatchObject({
      scoreRow: false,
      urn: false,
      share: false,
    });
    expect(resultSections({ ...base, past: false })).toMatchObject({
      scoreRow: true,
      urn: true,
      share: true,
    });
  });

  it('shows no score row or share button on a missed past day', () => {
    expect(
      resultSections({
        cast: true,
        chatEnabled: false,
        chatAnswersLive: false,
        preview: false,
        past: true,
        missed: true,
      }),
    ).toMatchObject({ scoreRow: false, urn: false, share: false });
  });
});
