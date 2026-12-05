/** The address parameter that opens a past day's result. */
export const TAG_PARAM = 'tag';

export type TagTarget =
  | { kind: 'none' }
  | { kind: 'today' }
  | { kind: 'past'; number: number };

/**
 * Which day `?tag=N` asks for. The address can be edited by hand, so
 * anything that is not a whole day already played or missed (zero, negative,
 * fractional, words, a future day, a day after the last puzzle) falls back
 * to the normal page instead of failing. Today's own number is today's
 * page, which has its own address.
 *
 * `todayNumber` is today's puzzle number, or `lastNumber + 1` once the run is
 * over, so every puzzle of the run is then a past day.
 */
export function parseTag(
  search: string,
  todayNumber: number,
  lastNumber: number,
): TagTarget {
  const raw = new URLSearchParams(search).get(TAG_PARAM);
  if (raw === null || !/^\d+$/.test(raw)) {
    return { kind: 'none' };
  }
  const number = Number(raw);
  // Checked first: once the run is over, `todayNumber` names no puzzle.
  if (number < 1 || number > lastNumber) {
    return { kind: 'none' };
  }
  if (number === todayNumber) {
    return { kind: 'today' };
  }
  if (number > todayNumber) {
    return { kind: 'none' };
  }
  return { kind: 'past', number };
}

export function pastDayHref(number: number): string {
  return `/stimmts?${TAG_PARAM}=${number}`;
}
