import { describe, expect, it } from 'bun:test';
import { parseForegroundPush } from './foreground';

const ORIGIN = 'https://wahl.chat';
const payload = {
  notification: { title: 'Hot Topic', body: 'Rentenpaket' },
  data: {
    kind: 'hot_topic',
    url: 'https://wahl.chat/?item=x&via=push-hot_topic',
  },
};

describe('parseForegroundPush', () => {
  it('reads a push we sent', () => {
    expect(parseForegroundPush(payload, ORIGIN)).toEqual({
      kind: 'hot_topic',
      title: 'Hot Topic',
      body: 'Rentenpaket',
      url: 'https://wahl.chat/?item=x&via=push-hot_topic',
    });
  });

  it('never leads off the site', () => {
    const away = { ...payload, data: { ...payload.data, url: 'https://x.y/' } };
    expect(parseForegroundPush(away, ORIGIN)).toBeNull();
  });

  it('ignores pushes of another kind or without a title', () => {
    const other = { ...payload, data: { ...payload.data, kind: 'migration' } };
    expect(parseForegroundPush(other, ORIGIN)).toBeNull();
    expect(
      parseForegroundPush({ data: payload.data, notification: {} }, ORIGIN),
    ).toBeNull();
    expect(parseForegroundPush({}, ORIGIN)).toBeNull();
  });
});
