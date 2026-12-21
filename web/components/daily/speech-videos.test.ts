import { describe, expect, it } from 'bun:test';
import type { DigestSessionSection } from '@/lib/firebase/firebase.types';
import { sectionMedia } from './speech-videos';

const caption = (speaker: string, time: string) => `${speaker} · ab ${time}`;
const LABEL = 'Deutsch';

const SECTION: DigestSessionSection = {
  topic: 'wirtschaft',
  headline: 'Wohnungsbau',
  summary: '',
  agenda_items: ['TOP 1'],
  citations: [],
  video_url: 'https://video/agenda.mp4#t=12',
};

describe('sectionMedia', () => {
  it('plays from the second the poster shows', () => {
    const media = sectionMedia(
      {
        ...SECTION,
        card_video: {
          video_url: 'https://video/a.mp4',
          start: 83.5,
          poster_url: 'https://posters/a.webp',
          speaker: 'Anna',
          party_name: 'SPD',
        },
      },
      caption,
      'de',
      LABEL,
    );
    expect(media?.src).toBe('https://video/a.mp4#t=83.5');
    expect(media?.poster).toBe('https://posters/a.webp');
    expect(media?.caption).toBe('Anna (SPD) · ab 1:23');
  });

  it('names the speaker without a start time near the beginning', () => {
    const media = sectionMedia(
      {
        ...SECTION,
        card_video: {
          video_url: 'https://video/a.mp4',
          start: 0.5,
          poster_url: null,
          speaker: 'Clara',
          party_name: null,
        },
      },
      caption,
      'de',
      LABEL,
    );
    expect(media?.caption).toBe('Clara');
    expect(media?.poster).toBeNull();
  });

  it('falls back to the agenda video without a poster or a choice of its own', () => {
    const media = sectionMedia(SECTION, caption, 'de', LABEL);
    expect(media?.src).toBe('https://video/agenda.mp4#t=0.5');
    expect(media?.poster).toBeNull();
    expect(media?.caption).toBeNull();
    expect(
      sectionMedia({ ...SECTION, video_url: null }, caption, 'de', LABEL),
    ).toBeNull();
  });

  it('keeps a local preview audio summary', () => {
    const media = sectionMedia(
      {
        ...SECTION,
        audio: { title: 'Kurz gehört', url: 'https://audio/a.mp3' },
      },
      caption,
      'de',
      LABEL,
    );
    expect(media?.kind).toBe('audio');
    expect(media?.caption).toBe('Kurz gehört');
  });

  it('carries the subtitle track of the page locale only', () => {
    const section: DigestSessionSection = {
      ...SECTION,
      card_video: {
        video_url: 'https://video/a.mp4',
        start: 12,
        poster_url: null,
        speaker: 'Anna',
        party_name: null,
        subtitles: {
          shift: 3.5,
          tracks: { de: '7655857/ab12.de.vtt', en: '7655857/ab12.en.vtt' },
          source_hash: 'ab12',
          attempts: 0,
        },
      },
    };
    expect(
      sectionMedia(section, caption, 'en', 'English (machine translation)')
        ?.subtitles,
    ).toEqual({
      src: '/feed-subtitles/7655857/ab12.en.vtt',
      srclang: 'en',
      label: 'English (machine translation)',
    });
    expect(sectionMedia(section, caption, 'de', LABEL)?.subtitles).toEqual({
      src: '/feed-subtitles/7655857/ab12.de.vtt',
      srclang: 'de',
      label: 'Deutsch',
    });
  });

  it('has no track where the page locale has none', () => {
    const section: DigestSessionSection = {
      ...SECTION,
      card_video: {
        video_url: 'https://video/a.mp4',
        start: 12,
        poster_url: null,
        speaker: 'Anna',
        party_name: null,
        subtitles: {
          shift: null,
          tracks: { de: '7655857/ab12.de.vtt' },
          source_hash: 'ab12',
          attempts: 1,
        },
      },
    };
    expect(
      sectionMedia(section, caption, 'en', 'English')?.subtitles,
    ).toBeNull();
    expect(
      sectionMedia(SECTION, caption, 'en', 'English')?.subtitles,
    ).toBeNull();
  });
});
