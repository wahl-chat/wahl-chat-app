import { TIME_ZONE, berlinDate, daysBetween } from '@/lib/stimmts/berlin-time';
import type { StimmtsContent } from '@/lib/stimmts/content';
import { getTodaysPuzzle } from '@/lib/stimmts/schedule';
import type { StimmtsStatus } from '@/lib/stimmts/status';
import type { Puzzle } from '@/lib/stimmts/types';

/** The reminder's hour, Berlin time. */
export const STIMMTS_PUSH_HOUR = 8;

const hourFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  hourCycle: 'h23',
});

export function berlinHour(now: Date): number {
  return Number(hourFormatter.format(now));
}

export type StimmtsPushPlan =
  | { send: true; date: string; puzzle: Puzzle }
  | { send: false; reason: string };

/**
 * Whether this call sends today's reminder. Vercel runs crons in UTC, so
 * the route is called at two UTC hours and only the one that is 8 o'clock
 * in Berlin, in summer or winter, goes on. `force` skips that check for a
 * test send.
 */
export function planStimmtsPush({
  status,
  content,
  now,
  force = false,
}: {
  status: StimmtsStatus;
  content: StimmtsContent | null;
  now: Date;
  force?: boolean;
}): StimmtsPushPlan {
  if (!force && berlinHour(now) !== STIMMTS_PUSH_HOUR) {
    return { send: false, reason: 'not the hour' };
  }
  if (!status.enabled) {
    return { send: false, reason: 'game off' };
  }
  if (!content) {
    return { send: false, reason: 'content unreadable' };
  }
  const today = getTodaysPuzzle({
    schedule: { startDate: status.launchDate, puzzleIds: content.puzzleIds },
    puzzles: content.puzzles,
    now,
  });
  if (today.status !== 'active') {
    return { send: false, reason: `no puzzle today (${today.status})` };
  }
  return { send: true, date: berlinDate(now), puzzle: today.puzzle };
}

/** A sitting day older than this is not news any more, so the first run of
 * a new deployment does not push last week's debate. */
export const HOT_TOPIC_MAX_AGE_DAYS = 2;

export function isFreshEdition(date: string, now: Date): boolean {
  const age = daysBetween(date, berlinDate(now));
  return age >= 0 && age <= HOT_TOPIC_MAX_AGE_DAYS;
}
