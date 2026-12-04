'use client';

import { StimmtsInviteCard } from '@/components/daily/stimmts-feed-card';
import { rememberEntry } from '@/lib/stimmts/analytics';
import { berlinDate, nextPuzzleAt } from '@/lib/stimmts/berlin-time';
import {
  type StimmtsContent,
  createSchedule,
  puzzleCount,
} from '@/lib/stimmts/content';
import { deckCards } from '@/lib/stimmts/deck';
import { type FeedEntry, nextFeedTick } from '@/lib/stimmts/feed-entry';
import { resolveClock, withPreviewDay } from '@/lib/stimmts/preview';
import { getGame } from '@/lib/stimmts/progress';
import { getTodaysPuzzle } from '@/lib/stimmts/schedule';
import { resolveLaunch } from '@/lib/stimmts/status';
import { beforeLaunchText, runOverText } from '@/lib/stimmts/status-copy';
import { styleStore, useStimmtsStyle } from '@/lib/stimmts/style-store';
import { localizedContent } from '@/lib/stimmts/translation';
import { useProgress } from '@/lib/stimmts/use-progress';
import { useStimmtsStatus } from '@/lib/stimmts/use-stimmts-status';
import { RotateCw } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import CardDeck from './card-deck';
import Countdown from './countdown';
import PillButton from './pill-button';
import StatusScreen, { LoadingScreen } from './status-screen';
import StimmtsLogo from './stimmts-logo';
import StyleFrame from './style-frame';

type Props = {
  /** Decided on the server (see isPreviewEnabled). */
  previewEnabled: boolean;
  /** Read on the server; null when Firestore could not be read. */
  content: StimmtsContent | null;
};

type PlayEntry = Extract<FeedEntry, { kind: 'play' }>;

/**
 * The invitation with its own ticking clock, since the page's clock only
 * moves with the Berlin day. The countdown always runs on the real time,
 * also in preview, where the page's day is a chosen one.
 */
function Invite({
  number,
  shortName,
  href,
}: {
  number: number;
  shortName: string;
  href: string;
}) {
  const [now, setNow] = useState(() => new Date());
  // Re-armed on each tick: the delay to the next tick is not constant, so one
  // interval fixed at mount would drift off the displayed seconds.
  useEffect(() => {
    const timer = setTimeout(
      () => setNow(new Date()),
      nextFeedTick('play', now),
    );
    return () => clearTimeout(timer);
  }, [now]);
  const entry: PlayEntry = {
    kind: 'play',
    number,
    shortName,
    endsAt: nextPuzzleAt(now),
  };
  return (
    <StimmtsInviteCard
      entry={entry}
      now={now}
      shine={false}
      inFeed={false}
      href={href}
      onOpen={() => rememberEntry('menu')}
    />
  );
}

function StatusLine({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex max-w-[36ch] flex-col gap-1 text-center">
      <p className="font-display text-xl font-extrabold">{title}</p>
      <p className="text-[var(--daily-muted)]">{text}</p>
    </div>
  );
}

function Page({ children }: { children: ReactNode }) {
  const { style } = useStimmtsStyle();
  return <StyleFrame style={style}>{children}</StyleFrame>;
}

function DeckPage({ previewEnabled, content: germanContent }: Props) {
  const t = useTranslations('stimmts');
  const locale = useLocale();
  // The cards name each day's vote in the reader's language where they can.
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

  const refreshClock = useCallback(() => {
    const next = new Date();
    setNow((current) =>
      current && berlinDate(current) === berlinDate(next) ? current : next,
    );
    setSearch(window.location.search);
  }, []);

  // Device state is read after mount, so the server's render and the first
  // browser render are identical.
  useEffect(() => {
    hydrate();
    styleStore.getState().hydrate();
    refreshClock();
  }, [hydrate, refreshClock]);

  // A tab left open, or one restored on "back", catches up with what was
  // played since and with the date whenever it comes into view.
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
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('pageshow', catchUp);
      window.removeEventListener('focus', catchUp);
      window.removeEventListener('storage', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh, refreshClock]);

  // Past Berlin midnight the page moves on to the new day by itself; the
  // extra second keeps the timer from firing just before the day changes.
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
    return (
      <Page>
        <LoadingScreen />
      </Page>
    );
  }
  // The puzzles are read on the server, so only a reload reads them again.
  if (launch.kind === 'unreachable' || (launch.kind === 'on' && !content)) {
    return (
      <Page>
        <StatusScreen
          title={t('status.unreachableTitle')}
          text={t('status.unreachableCheck')}
        >
          <PillButton
            onClick={
              launch.kind === 'unreachable'
                ? retry
                : () => window.location.reload()
            }
          >
            <RotateCw aria-hidden strokeWidth={2.25} />
            {t('status.retry')}
          </PillButton>
        </StatusScreen>
      </Page>
    );
  }
  if (launch.kind === 'off' || !schedule || !content) {
    return (
      <Page>
        <StatusScreen
          title={t('status.comingSoonTitle')}
          text={t('status.comingSoonText')}
        />
      </Page>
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
  const played =
    today.status === 'active' &&
    getGame(progress, today.puzzle.id).finishedOn !== null;
  // Once the run is over every puzzle is a past day.
  const todayNumber = today.status === 'active' ? today.number : count + 1;
  const cards = deckCards({
    schedule,
    puzzles,
    progress,
    throughNumber:
      today.status === 'active'
        ? today.number
        : today.status === 'finished'
          ? count
          : 0,
    todayNumber,
  }).map((card) => ({
    ...card,
    href: withPreviewDay(card.href, search, previewEnabled),
  }));

  return (
    <Page>
      <div className="flex flex-col gap-8">
        <div className="flex flex-col items-center gap-5">
          <StimmtsLogo className="text-[28px]" />
          {today.status === 'active' && !played && (
            <div className="w-full">
              <Invite
                // A new day's puzzle starts its own countdown.
                key={today.puzzle.id}
                number={today.number}
                shortName={today.puzzle.shortName}
                href={withPreviewDay('/stimmts', search, previewEnabled)}
              />
            </div>
          )}
          {played && <Countdown size="compact" />}
          {today.status === 'not-started' && (
            <StatusLine
              title={t('status.beforeLaunchTitle')}
              text={beforeLaunchText(today.startsOn, locale)}
            />
          )}
          {today.status === 'finished' && (
            <StatusLine
              title={t('status.runOverTitle')}
              text={runOverText(count, locale)}
            />
          )}
        </div>
        <CardDeck cards={cards} />
      </div>
    </Page>
  );
}

export default DeckPage;
