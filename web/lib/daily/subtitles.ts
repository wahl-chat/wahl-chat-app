import type { Locale } from '@/i18n/locales';
import type { StorageLike } from '@/lib/browser-storage';
import type { CardVideo } from '@/lib/firebase/firebase.types';

/** Off hides every subtitle track, whatever the feed job stored. */
export const SPEECH_SUBTITLES_ENABLED = true;

/** Served same-origin by a rewrite in `next.config.ts`, so the track needs
 * no CORS and no `crossorigin` attribute. */
const SUBTITLES_PATH = '/feed-subtitles/';

export type SubtitleTrack = { src: string; srclang: Locale };

/**
 * The page locale's subtitles, or null. Only that language is offered, so
 * the browser's menu holds it and "off"; a locale without its own file gets
 * nothing rather than another language's text.
 */
export function subtitleTrack(
  card: CardVideo | null | undefined,
  locale: Locale,
  enabled: boolean = SPEECH_SUBTITLES_ENABLED,
): SubtitleTrack | null {
  const path = card?.subtitles?.tracks[locale];
  if (!enabled || !path) {
    return null;
  }
  return { src: `${SUBTITLES_PATH}${path}`, srclang: locale };
}

function choiceKey(locale: Locale): string {
  return `video:subtitles:${locale}`;
}

/**
 * Whether subtitles start on. Off in German, which the speakers speak, and on
 * in every other language, unless the reader chose otherwise in that
 * language: one language's choice says nothing about another's.
 */
export function subtitlesOn(
  locale: Locale,
  storage: StorageLike | null,
): boolean {
  return savedChoice(locale, storage) ?? locale !== 'de';
}

function savedChoice(
  locale: Locale,
  storage: StorageLike | null,
): boolean | null {
  try {
    const value = storage?.getItem(choiceKey(locale));
    return value === 'on' ? true : value === 'off' ? false : null;
  } catch {
    return null;
  }
}

/** Kept on the device only, never sent anywhere or tied to the uid. */
export function saveSubtitlesChoice(
  locale: Locale,
  on: boolean,
  storage: StorageLike | null,
): void {
  try {
    storage?.setItem(choiceKey(locale), on ? 'on' : 'off');
  } catch {
    // Storage blocked: the choice is simply not remembered.
  }
}
