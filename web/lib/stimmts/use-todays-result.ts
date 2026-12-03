'use client';

import { berlinDate } from '@/lib/stimmts/berlin-time';
import { nextFeedTick } from '@/lib/stimmts/feed-entry';
import { presenceAfter } from '@/lib/stimmts/presence';
import { type TodaysResult, todaysResult } from '@/lib/stimmts/todays-result';
import { useProgress } from '@/lib/stimmts/use-progress';
import { useEffect, useState } from 'react';

/**
 * Today's result on this device, kept current: a tab left open past Berlin
 * midnight drops yesterday's score, and a game finished in another tab
 * counts on return. Null on the server and in the first browser render, so
 * both agree. It also keeps the presence mark on <html> current, which the
 * feed card's CSS reads, on pages without the feed card to do it.
 */
export function useTodaysResult(): TodaysResult | null {
  const hydrate = useProgress((s) => s.hydrate);
  const hydrated = useProgress((s) => s.hydrated);
  const refresh = useProgress((s) => s.refresh);
  const progress = useProgress((s) => s.progress);
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    hydrate();
    setNow(new Date());
    // A sleeping device delays timers, so coming back reads the clock again.
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        refresh();
        setNow(new Date());
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [hydrate, refresh]);

  useEffect(() => {
    if (!now) {
      return;
    }
    const timer = setTimeout(
      () => setNow(new Date()),
      nextFeedTick('played', now),
    );
    return () => clearTimeout(timer);
  }, [now]);

  const result =
    hydrated && now ? todaysResult(progress, berlinDate(now)) : null;
  const playedToday = result !== null;

  useEffect(() => {
    if (!hydrated || !now) {
      return;
    }
    const root = document.documentElement;
    const mark = presenceAfter(root.dataset.stimmts, playedToday);
    if (mark && root.dataset.stimmts !== mark) {
      root.dataset.stimmts = mark;
    }
  }, [hydrated, now, playedToday]);

  return result;
}
