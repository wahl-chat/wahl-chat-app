import { LOCALE_INFO, type Locale } from '@/i18n/locales';
import { TIME_ZONE, calendarDay } from './berlin-time';
import { stimmtsT } from './i18n';
import type { VoteAnswer } from './types';

/** "Ja", "Nein", "Enthaltung" in the reader's language. */
export function answerLabel(answer: VoteAnswer, locale: Locale): string {
  return stimmtsT(locale)(`answers.${answer}`);
}

function format(
  isoDate: string,
  locale: Locale,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat(LOCALE_INFO[locale].intl, {
    ...options,
    timeZone: TIME_ZONE,
  }).format(calendarDay(isoDate));
}

/** 2026-07-10 becomes "10. Juli 2026" ("10 July 2026"). */
export function formatDate(isoDate: string, locale: Locale): string {
  return format(isoDate, locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/** The order the answer buttons are shown in. */
export const ANSWER_ORDER: VoteAnswer[] = ['yes', 'no', 'abstain'];

// Party names are names: they read the same in every language.
const PARTY_LABELS: Record<string, string> = {
  linke: 'Die Linke',
  spd: 'SPD',
  gruene: 'Bündnis 90/Die Grünen',
  cdu: 'CDU/CSU',
  afd: 'AfD',
};

/** Falls back to the slug, so an unexpected party still shows up. */
export function partyLabel(partyId: string): string {
  return PARTY_LABELS[partyId] ?? partyId;
}

export function weekdayName(isoDate: string, locale: Locale): string {
  return format(isoDate, locale, { weekday: 'long' });
}

/** 2026-09-25 becomes "25. September": the year is implied by the game's day. */
export function voteDateShort(isoDate: string, locale: Locale): string {
  return format(isoDate, locale, { day: 'numeric', month: 'long' });
}

/** 2026-11-15 becomes "Sonntag, 15. November", as the feed heads its days. */
export function feedDate(isoDate: string, locale: Locale): string {
  return format(isoDate, locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

/** 2026-11-15 becomes "Sonntag, 15. November 2026": a launch date. */
export function fullDate(isoDate: string, locale: Locale): string {
  return format(isoDate, locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/** 2026-11-15 becomes "Ergebnis vom 15. November": a past day's screen heading. */
export function pastResultHeading(isoDate: string, locale: Locale): string {
  return stimmtsT(locale)('dates.pastResult', {
    date: voteDateShort(isoDate, locale),
  });
}

// On its own, the short weekday has no dot in German ("Mo"), which is the
// form the cards are drawn with.
function shortWeekday(isoDate: string, locale: Locale): string {
  return format(isoDate, locale, { weekday: 'short' });
}

/** 2026-11-30 becomes "Mo, 30. Nov." ("Mon, 30 Nov"): the deck strips' date. */
export function shortFeedDate(isoDate: string, locale: Locale): string {
  const dayMonth = format(isoDate, locale, { day: 'numeric', month: 'short' });
  return `${shortWeekday(isoDate, locale)}, ${dayMonth}`;
}

/** 2026-11-01 becomes "So 1.11." ("Sun 1/11"), as on a Stimmkarte. */
export function shortDay(isoDate: string, locale: Locale): string {
  const day = calendarDay(isoDate);
  return stimmtsT(locale)('dates.shortDay', {
    weekday: shortWeekday(isoDate, locale),
    day: String(day.getUTCDate()),
    month: String(day.getUTCMonth() + 1),
  });
}

/**
 * "Ja bedeutet: dem … zustimmen." becomes "dem … zustimmen.", and "Yes
 * means: approve …" becomes "approve …": the screens set the "Ja" key
 * themselves.
 */
export function yesMeaning(yesMeans: string): string {
  return yesMeans.replace(/^\s*(Ja bedeutet|Yes means):\s*/i, '');
}
