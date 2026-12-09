import { describe, expect, it } from 'bun:test';
import {
  isGoneToken,
  isRejectedToken,
  messageUrl,
  pushOrigin,
  toFcmMessage,
} from './fcm';
import { hotTopicMessage, stimmtsMessage } from './messages';

const STIMMTS = stimmtsMessage({ title: 'T', body: 'B', play: 'Play' });
const HOT = hotTopicMessage(
  { title: 'Hot Topic', headline: 'H', read: 'Read', later: 'Later' },
  'item-1',
  null,
);

describe('messageUrl', () => {
  it('keeps German unprefixed and puts other languages under theirs', () => {
    expect(messageUrl(STIMMTS, 'de', 'https://wahl.chat')).toBe(
      'https://wahl.chat/stimmts?via=push-stimmts',
    );
    expect(messageUrl(STIMMTS, 'en', 'https://wahl.chat')).toBe(
      'https://wahl.chat/en/stimmts?via=push-stimmts',
    );
    expect(messageUrl(HOT, 'en', 'https://dev.wahl.chat')).toBe(
      'https://dev.wahl.chat/en?item=item-1&via=push-hot_topic',
    );
  });
});

describe('toFcmMessage', () => {
  it('builds a visible web push that our click handler can open', () => {
    const message = toFcmMessage({
      token: 'tok',
      message: STIMMTS,
      locale: 'de',
      origin: 'https://wahl.chat',
      iconDir: '/pwa/prod',
      ttlSeconds: 43200,
    });
    const url = 'https://wahl.chat/stimmts?via=push-stimmts';
    expect(message.token).toBe('tok');
    expect(message.data).toEqual({ url, kind: 'stimmts' });
    expect(message.webpush?.headers?.TTL).toBe('43200');
    expect(message.webpush?.fcmOptions?.link).toBe(url);
    expect(message.webpush?.notification).toMatchObject({
      title: 'T',
      body: 'B',
      icon: 'https://wahl.chat/pwa/prod/icon-192.png',
      badge: 'https://wahl.chat/pwa/badge-96.png',
      tag: 'stimmts',
      lang: 'de',
    });
    expect(message.webpush?.notification?.image).toBeUndefined();
  });
});

describe('isGoneToken', () => {
  it('drops tokens FCM says no longer reach a device', () => {
    expect(isGoneToken('messaging/registration-token-not-registered')).toBe(
      true,
    );
    expect(isGoneToken('messaging/invalid-registration-token')).toBe(true);
    expect(isGoneToken('messaging/internal-error')).toBe(false);
  });

  it('keeps tokens when FCM refuses the message itself', () => {
    expect(isGoneToken('messaging/invalid-argument')).toBe(false);
    expect(isGoneToken(undefined)).toBe(false);
  });
});

describe('isRejectedToken', () => {
  it('refuses a malformed or gone token when it is first stored', () => {
    expect(isRejectedToken('messaging/invalid-argument')).toBe(true);
    expect(isRejectedToken('messaging/registration-token-not-registered')).toBe(
      true,
    );
  });

  it('leaves other failures to the caller', () => {
    expect(isRejectedToken('messaging/internal-error')).toBe(false);
    expect(isRejectedToken(undefined)).toBe(false);
  });
});

describe('pushOrigin', () => {
  it('links production pushes to the real domain, whatever address ran', () => {
    expect(pushOrigin('prod', 'https://wahl-chat.vercel.app')).toBe(
      'https://wahl.chat',
    );
    expect(pushOrigin('dev', 'https://dev.wahl.chat')).toBe(
      'https://dev.wahl.chat',
    );
  });
});
