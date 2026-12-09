'use client';

import { Button } from '@/components/ui/button';
import { Link, useRouter } from '@/i18n/navigation';
import {
  addDays,
  berlinDate,
  daysBetween,
  nextPuzzleAt,
} from '@/lib/stimmts/berlin-time';
import { isSharedLink, shareChallenge } from '@/lib/stimmts/challenge';
import {
  type StimmtsContent,
  createSchedule,
  puzzleCount,
} from '@/lib/stimmts/content';
import { TAG_PARAM, parseTag, pastDayHref } from '@/lib/stimmts/past-day';
import { dayRecords } from '@/lib/stimmts/period';
import { resolveClock, withPreviewDay } from '@/lib/stimmts/preview';
import { getGame } from '@/lib/stimmts/progress';
import { STORAGE_KEY } from '@/lib/stimmts/progress-store';
import { getTodaysPuzzle, puzzleForDay } from '@/lib/stimmts/schedule';
import { resolveLaunch } from '@/lib/stimmts/status';
import { beforeLaunchText } from '@/lib/stimmts/status-copy';
import { styleStore } from '@/lib/stimmts/style-store';
import { localizedContent } from '@/lib/stimmts/translation';
import { useProgress } from '@/lib/stimmts/use-progress';
import { useStimmtsStatus } from '@/lib/stimmts/use-stimmts-status';
import { ArrowLeft, RotateCw } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ClosingScreen from './closing-screen';
import Countdown from './countdown';
import NewDayNotice from './new-day-notice';
import PillButton, { OUTLINE_BUTTON } from './pill-button';
import PuzzleGame from './puzzle-game';
import { BACK_LINK } from './result';
import StatusScreen, { LoadingScreen } from './status-screen';

function PreviewBar({ day, puzzleId }: { day: number; puzzleId?: string }) {
  const t = useTranslations('stimmts.preview');
  const resetGame = useProgress((state) => state.resetGame);

  // Replays this puzzle and keeps the other days, so the Wahlperiode across
  // several days can be tested without starting over.
  const resetPuzzle = () => {
    if (puzzleId) {
      resetGame(puzzleId);
    }
    window.location.reload();
  };
  // Everything the game saves, so the intro and the rating can be tested again.
  const resetEverything = () => {
    try {
      const keys = Object.keys(window.localStorage).filter(
        (key) => key === STORAGE_KEY || key.startsWith('stimmts:'),
      );
      for (const key of keys) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // Nothing saved, nothing to reset.
    }
    window.location.reload();
  };

  return (
    <div className="mt-6 flex flex-col gap-2 rounded-md border border-dashed border-[var(--daily-border)] p-3 text-xs text-[var(--daily-muted)]">
      <span>{t('bar', { day })}</span>
      <div className="flex flex-wrap gap-2">
        {puzzleId && (
          <Button
            size="sm"
            variant="outline"
            className={OUTLINE_BUTTON}
            onClick={resetPuzzle}
          >
            {t('resetPuzzle')}
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          className={OUTLINE_BUTTON}
          onClick={resetEverything}
        >
          {t('resetAll')}
        </Button>
      </div>
    </div>
  );
}

/**
 * Today's number in `?tag=` is today's page, which has its own address: it
 * is replaced, so "back" does not return to it.
 */
function DropTag({ onDrop }: { onDrop: () => void }) {
  // Once per mount: `onDrop` is a new function on every render, and the
  // address is already fixed by the time the next one lands.
  const dropped = useRef(false);
  useEffect(() => {
    if (!dropped.current) {
      dropped.current = true;
      onDrop();
    }
  }, [onDrop]);
  return null;
}

/** The address without `?tag=`, keeping the preview's `?day=`. */
function withoutTag(search: string): string {
  const params = new URLSearchParams(search);
  params.delete(TAG_PARAM);
  const query = params.toString();
  return query ? `/stimmts?${query}` : '/stimmts';
}

type Props = {
  /** Decided on the server (see isPreviewEnabled). */
  previewEnabled: boolean;
  /** Read on the server; null when Firestore could not be read. */
  content: StimmtsContent | null;
};

function StimmtsGame({ previewEnabled, content: germanContent }: Props) {
  const t = useTranslations('stimmts');
  const locale = useLocale();
  // Every screen shows the puzzles in the reader's language where a current
  // translation exists; ids, numbers and answers are the same either way.
  const content = useMemo(
    () => germanContent && localizedContent(germanContent, locale),
    [germanContent, locale],
  );
  const hydrate = useProgress((state) => state.hydrate);
  const hydrated = useProgress((state) => state.hydrated);
  const refresh = useProgress((state) => state.refresh);
  const progress = useProgress((state) => state.progress);
  const { state: status, retry } = useStimmtsStatus();
  const [now, setNow] = useState<Date | null>(null);
  const [search, setSearch] = useState('');
  const router = useRouter();

  // Only a new Berlin day changes the game, so within a day the clock is
  // left as it is and nothing re-renders.
  const refreshClock = useCallback(() => {
    const next = new Date();
    setNow((current) =>
      current && berlinDate(current) === berlinDate(next) ? current : next,
    );
    setSearch(window.location.search);
  }, []);

  // Everything that depends on the player's browser (saved progress, the time,
  // the address) is read after mount, so the server's first render and the
  // browser's first render are identical.
  useEffect(() => {
    hydrate();
    // The result screen draws in the saved style from its first paint, so the
    // style is read with the progress, not when the result mounts.
    styleStore.getState().hydrate();
    refreshClock();
  }, [hydrate, refreshClock]);

  // The page may be an older copy: a tab left open, or one the browser
  // restores on "back". Whenever it comes back into view it catches up with
  // what was played since and with the date, so it never shows (or accepts)
  // stale answers or yesterday's puzzle. A timer alone is not enough for the
  // date: a sleeping phone or a frozen background tab can hold it back.
  useEffect(() => {
    const catchUp = () => {
      refresh();
      refreshClock();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        catchUp();
      }
    };
    window.addEventListener('pageshow', catchUp);
    window.addEventListener('focus', catchUp);
    window.addEventListener('storage', refresh);
    // Back and forward between past days change only the address, which
    // this page reads itself.
    window.addEventListener('popstate', refreshClock);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('pageshow', catchUp);
      window.removeEventListener('focus', catchUp);
      window.removeEventListener('storage', refresh);
      window.removeEventListener('popstate', refreshClock);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh, refreshClock]);

  // A page left open past Berlin midnight switches to the new day's puzzle by
  // itself. The extra second keeps the timer from firing just before the day
  // changes. A sleeping device fires it late, on waking, which is just as good.
  useEffect(() => {
    if (!now) {
      return;
    }
    const wait = nextPuzzleAt(new Date()).getTime() - Date.now();
    const timer = setTimeout(refreshClock, wait + 1000);
    return () => clearTimeout(timer);
  }, [now, refreshClock]);

  const launch = now
    ? resolveLaunch(status, previewEnabled, berlinDate(now))
    : null;
  const launchDate = launch?.kind === 'on' ? launch.launchDate : null;
  const schedule = useMemo(
    () =>
      launchDate === null || content === null
        ? null
        : createSchedule(content, launchDate),
    [content, launchDate],
  );

  if (!now || !hydrated || !launch || launch.kind === 'loading') {
    return <LoadingScreen />;
  }
  // The puzzles are read on the server, so only a reload reads them again.
  if (launch.kind === 'on' && content === null) {
    return (
      <StatusScreen
        title={t('status.unreachableTitle')}
        text={t('status.unreachableReload')}
      >
        <PillButton onClick={() => window.location.reload()}>
          <RotateCw aria-hidden strokeWidth={2.25} />
          {t('status.retry')}
        </PillButton>
      </StatusScreen>
    );
  }
  if (launch.kind === 'unreachable') {
    return (
      <StatusScreen
        title={t('status.unreachableTitle')}
        text={t('status.unreachableCheck')}
      >
        <PillButton onClick={retry}>
          <RotateCw aria-hidden strokeWidth={2.25} />
          {t('status.retry')}
        </PillButton>
      </StatusScreen>
    );
  }
  if (launch.kind === 'off' || !schedule || !content) {
    return (
      <StatusScreen
        title={t('status.comingSoonTitle')}
        text={t('status.comingSoonText')}
      />
    );
  }

  const { puzzles } = content;
  const count = puzzleCount(content);
  const clock = resolveClock({
    previewEnabled,
    search,
    launchDate: schedule.startDate,
    puzzleCount: count,
    now,
  });
  const today = getTodaysPuzzle({ schedule, puzzles, now: clock.now });
  const dayPuzzle = (number: number) =>
    puzzleForDay({ schedule, puzzles, number });
  const scrollTop = () => window.scrollTo({ top: 0 });

  // Before the launch there are no past days. Once the run is over, every
  // puzzle is one, and the period is as complete as it will get.
  const todayNumber =
    today.status === 'active'
      ? today.number
      : today.status === 'finished'
        ? count + 1
        : null;
  const todayCast =
    today.status === 'active'
      ? getGame(progress, today.puzzle.id).cast
      : today.status === 'finished';
  const target =
    todayNumber === null
      ? ({ kind: 'none' } as const)
      : parseTag(search, todayNumber, count);
  const pastPuzzle = target.kind === 'past' ? dayPuzzle(target.number) : null;

  const openDay = (number: number) => {
    // The day already on screen: another push would only add a duplicate
    // step to "back".
    if (target.kind === 'past' && target.number === number) {
      return;
    }
    const href = withPreviewDay(pastDayHref(number), search, previewEnabled);
    router.push(href);
    // The page reads the address itself, so it follows the push at once
    // rather than waiting for a focus or popstate to catch up.
    setSearch(href.slice(href.indexOf('?')));
    scrollTop();
  };

  if (target.kind === 'past' && pastPuzzle && todayNumber !== null) {
    const playDate = addDays(schedule.startDate, target.number - 1);
    return (
      <>
        <PuzzleGame
          // Each day is its own game: its own view and its own conversation.
          key={`past-${target.number}`}
          number={target.number}
          puzzle={pastPuzzle}
          puzzles={puzzles}
          schedule={schedule}
          preview={previewEnabled}
          today={playDate}
          past={{ todayNumber, todayCast }}
          topLink={
            <Button asChild variant="ghost" size="lg" className={BACK_LINK}>
              <Link href="/stimmts/karten">
                <ArrowLeft aria-hidden strokeWidth={2.25} className="size-5" />
                {t('result.backToDeck')}
              </Link>
            </Button>
          }
          onOpenDay={openDay}
        />
        {previewEnabled && (
          // Resetting the day on screen turns it into a missed day, which is
          // how the "Verpasst" card is tried out.
          <PreviewBar
            day={daysBetween(schedule.startDate, berlinDate(clock.now)) + 1}
            puzzleId={pastPuzzle.id}
          />
        )}
      </>
    );
  }

  return (
    <>
      {target.kind === 'today' && (
        <DropTag
          onDrop={() => {
            const href = withoutTag(search);
            router.replace(href);
            setSearch(href.slice('/stimmts'.length));
          }}
        />
      )}
      {today.status === 'active' && <NewDayNotice puzzleId={today.puzzle.id} />}
      {today.status === 'active' && (
        <PuzzleGame
          // A new puzzle must start from its own briefing, not inherit the
          // previous puzzle's "already started" state.
          key={today.puzzle.id}
          number={today.number}
          puzzle={today.puzzle}
          puzzles={puzzles}
          schedule={schedule}
          preview={previewEnabled}
          today={berlinDate(clock.now)}
          sharedLink={isSharedLink(search, berlinDate(clock.now), count)}
          challenge={shareChallenge({
            search,
            puzzleCount: count,
            today: berlinDate(clock.now),
            playedToday: getGame(progress, today.puzzle.id).finishedOn !== null,
            locale,
          })}
          onOpenDay={openDay}
        />
      )}
      {today.status === 'not-started' && (
        <StatusScreen
          title={t('status.beforeLaunchTitle')}
          text={beforeLaunchText(today.startsOn, locale)}
        >
          {today.startsOn === addDays(berlinDate(clock.now), 1) && (
            <Countdown label={t('status.startsIn')} />
          )}
        </StatusScreen>
      )}
      {today.status === 'finished' && (
        <ClosingScreen
          days={dayRecords({
            schedule,
            puzzles,
            progress,
            throughNumber: count,
          })}
          onOpenDay={openDay}
        />
      )}
      {previewEnabled && (
        <PreviewBar
          day={daysBetween(schedule.startDate, berlinDate(clock.now)) + 1}
          puzzleId={today.status === 'active' ? today.puzzle.id : undefined}
        />
      )}
    </>
  );
}

export default StimmtsGame;
