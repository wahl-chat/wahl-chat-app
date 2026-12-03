import { TIME_ZONE, calendarDay } from './berlin-time';
import type { PuzzleOutcome, VoteAnswer } from './types';

export const ANSWER_LABELS: Record<VoteAnswer, string> = {
  yes: 'Ja',
  no: 'Nein',
  abstain: 'Enthaltung',
};

export const OUTCOME_LABELS: Record<PuzzleOutcome, string> = {
  accepted: 'angenommen',
  rejected: 'abgelehnt',
};

/** 2026-07-10 becomes "10. Juli 2026". */
export function formatDate(isoDate: string): string {
  return calendarDay(isoDate).toLocaleDateString('de-DE', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: TIME_ZONE,
  });
}

/** The order the answer buttons are shown in. */
export const ANSWER_ORDER: VoteAnswer[] = ['yes', 'no', 'abstain'];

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

export const WEEKDAYS = [
  'Sonntag',
  'Montag',
  'Dienstag',
  'Mittwoch',
  'Donnerstag',
  'Freitag',
  'Samstag',
];

export function weekdayName(isoDate: string): string {
  return WEEKDAYS[calendarDay(isoDate).getUTCDay()];
}

/** 2026-09-25 becomes "25. September": the year is implied by the game's day. */
export function voteDateShort(isoDate: string): string {
  return formatDate(isoDate).replace(/\s\d{4}$/, '');
}

/** 2026-11-15 becomes "Sonntag, 15. November", as the feed heads its days. */
export function feedDate(isoDate: string): string {
  return `${weekdayName(isoDate)}, ${voteDateShort(isoDate)}`;
}

/** 2026-11-15 becomes "Ergebnis vom 15. November": a past day's screen heading. */
export function pastResultHeading(isoDate: string): string {
  return `Ergebnis vom ${voteDateShort(isoDate)}`;
}

// Three letters and a dot, except the months that are already short.
const MONTH_ABBREVIATIONS = [
  'Jan.',
  'Feb.',
  'Mär.',
  'Apr.',
  'Mai',
  'Juni',
  'Juli',
  'Aug.',
  'Sep.',
  'Okt.',
  'Nov.',
  'Dez.',
];

/** 2026-11-30 becomes "Mo, 30. Nov.": the deck strips' short feedDate. */
export function shortFeedDate(isoDate: string): string {
  const day = calendarDay(isoDate);
  const month = MONTH_ABBREVIATIONS[day.getUTCMonth()];
  return `${weekdayName(isoDate).slice(0, 2)}, ${day.getUTCDate()}. ${month}`;
}

/** 2026-11-01 becomes "So 1.11.", as on a Stimmkarte. */
export function shortDay(isoDate: string): string {
  const day = calendarDay(isoDate);
  return `${weekdayName(isoDate).slice(0, 2)} ${day.getUTCDate()}.${day.getUTCMonth() + 1}.`;
}

/** "Ja bedeutet: dem … zustimmen." becomes "dem … zustimmen." */
export function yesMeaning(yesMeans: string): string {
  return yesMeans.replace(/^\s*Ja bedeutet:\s*/, '');
}
