'use client';

import AiDisclaimer from '@/components/legal/ai-disclaimer';
import type { Locale } from '@/i18n/locales';
import { FEED_CHAT_ENABLED } from '@/lib/daily/chat-handoff';
import { feedToDigests } from '@/lib/daily/editions';
import {
  buildFeed,
  feedLists,
  isPendingDay,
  isWaitingDigest,
  rankFeed,
  windowedDigests,
} from '@/lib/daily/feed';
import { deeperState, trailDepth } from '@/lib/daily/feed-trail';
import {
  DEFAULT_FILTER,
  type FeedFilter,
  KIND_PARAM,
  isDefaultFilter,
  kindParamValue,
} from '@/lib/daily/filter';
import { findItem } from '@/lib/daily/items';
import {
  type OlderCursor,
  type Pages,
  appendPages,
  cursorKey,
  olderCursors,
} from '@/lib/daily/paging';
import {
  BUNDESTAG,
  DEFAULT_SELECTION,
  STATE_PARAM,
  STATE_STORAGE_KEY,
  type StateSelection,
  parliamentsFor,
  parseStateParam,
} from '@/lib/daily/region';
import { landingDay } from '@/lib/daily/share';
import { TOPICS_PARAM } from '@/lib/daily/topics';
import {
  getLinkedFeedDay,
  getOlderParliamentFeed,
} from '@/lib/firebase/firebase-server';
import type {
  DailyDigest,
  DigestParliamentId,
  FeedPage,
  GlossaryEntry,
  ParliamentFeed,
  SittingCalendar,
} from '@/lib/firebase/firebase.types';
import type { StimmtsContent } from '@/lib/stimmts/content';
import type { StimmtsStatus } from '@/lib/stimmts/status';
import { cn } from '@/lib/utils';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { FOCUS_RING, MUTED_TEXT } from './card-styles';
import DailyDaySection from './daily-day-section';
import { DailyDetailDialog } from './daily-detail-dialog';
import { FeedFilters, FilterBar, ParliamentSelector } from './daily-filters';
import DaySkeleton from './day-skeleton';
import { FeedAskBar, FeedChatProvider, HeaderAsk } from './feed-chat';
import { OpenFeedItemContext } from './feed-nav';
import { GlossaryProvider } from './glossary-text';
import StimmtsFeedCard from './stimmts-feed-card';
import StimmtsFeedbackCard from './stimmts-feedback-card';

const ITEM_PARAM = 'item';

type Props = {
  /** Each parliament's latest slice; older ones load on request. */
  feeds: Record<DigestParliamentId, FeedPage>;
  /** Local dev previews, see `lib/daily/local-preview.ts`. */
  previewDigests?: DailyDigest[];
  /** From the URL; `undefined` lets the stored choice decide. */
  initialStates: StateSelection | undefined;
  initialFilter: FeedFilter;
  initialItem: string | undefined;
  /** A shared day (`?tag=`), scrolled to once the feed is there. */
  initialDay?: string;
  /** The day of a shared item, which may be older than the first slice. */
  linkedDay?: ParliamentFeed | null;
  /** The Bundestag's sitting weeks, for the parliament field. */
  calendar?: SittingCalendar | null;
  /** The days the Bundestag's feed has content for. */
  editionDates?: string[];
  /** The explained expert terms, for the whole feed. */
  glossary?: GlossaryEntry[];
  /** Whether readers may rate positions and votes, see `DailyDetailDialog`. */
  opinionsEnabled?: boolean;
  /** The Stimmt's? switch as the server read it; the card follows it live. */
  stimmtsStatus?: StimmtsStatus;
  /** The puzzles, read on the server; without them there is no card. */
  stimmtsContent?: StimmtsContent | null;
};

type View = {
  states: StateSelection;
  filter: FeedFilter;
  item: string | null;
};

/**
 * Mirror the view into the URL without a server round-trip, so a shared
 * link reproduces it, down to an opened item. The item stays a query on the
 * feed, not its own page's address: the router may ask the server for this
 * URL (Back and Forward do), and the feed's own route answers with the feed.
 */
function syncUrl({ states, filter, item }: View) {
  const url = new URL(window.location.href);
  const set = (key: string, value: string | null) =>
    value ? url.searchParams.set(key, value) : url.searchParams.delete(key);
  set(STATE_PARAM, states.join(',').toLowerCase() || null);
  set(TOPICS_PARAM, filter.topics.join(',') || null);
  set(KIND_PARAM, kindParamValue(filter.kinds));
  set(ITEM_PARAM, item);
  // Keeps the entry's state: the router's and the item trail's depth.
  window.history.replaceState(window.history.state, '', url);
}

function storedStates(): StateSelection {
  try {
    return (
      parseStateParam(window.localStorage.getItem(STATE_STORAGE_KEY)) ??
      DEFAULT_SELECTION
    );
  } catch {
    return DEFAULT_SELECTION;
  }
}

function storeStates(states: StateSelection) {
  try {
    window.localStorage.setItem(STATE_STORAGE_KEY, states.join(','));
  } catch {
    // Storage blocked: the choice still holds for this visit via the URL.
  }
}

/**
 * Calls `onReach` while the returned element is near the viewport. The
 * observer is rebuilt on every `deps` change, and a fresh observer reports at
 * once, so a slice too short to fill the screen (a recess) chains straight
 * into the next load.
 */
function useNearViewport(onReach: () => void, enabled: boolean, deps: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  const onReachRef = useRef(onReach);
  useEffect(() => {
    onReachRef.current = onReach;
  });
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          onReachRef.current();
        }
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [enabled, deps]);
  return ref;
}

function digestsOf(pages: FeedPage[], locale: Locale): DailyDigest[] {
  return feedToDigests(
    {
      editions: pages.flatMap((p) => p.editions),
      items: pages.flatMap((p) => p.items),
    },
    locale,
  );
}

function digestsIn(
  pages: Pages,
  locale: Locale,
): Record<DigestParliamentId, DailyDigest[]> {
  return {
    bundestag: digestsOf(pages.bundestag, locale),
    landtag_st: digestsOf(pages.landtag_st, locale),
    landtag_bw: digestsOf(pages.landtag_bw, locale),
  };
}

function DailyFeed({
  feeds,
  previewDigests,
  initialStates,
  initialFilter,
  initialItem,
  initialDay,
  linkedDay,
  calendar = null,
  editionDates = [],
  glossary = [],
  opinionsEnabled = true,
  stimmtsStatus = { enabled: false },
  stimmtsContent = null,
}: Props) {
  // Both languages are loaded with the feed; the page's locale picks one.
  const locale = useLocale();
  const t = useTranslations('feed');
  const [states, setStates] = useState<StateSelection>(
    initialStates ?? DEFAULT_SELECTION,
  );
  const [filter, setFilter] = useState(initialFilter);
  const [openKey, setOpenKey] = useState<string | null>(initialItem ?? null);
  const [depth, setDepth] = useState(0);
  // A back already asked for; a second close before it lands is ignored.
  const backPending = useRef(false);
  const [pages, setPages] = useState<Pages>(() => ({
    bundestag: [feeds.bundestag],
    landtag_st: [feeds.landtag_st],
    landtag_bw: [feeds.landtag_bw],
  }));
  const [loadingOlder, setLoadingOlder] = useState(false);
  // Stops loading on scroll after a failure; a click retries.
  const [olderFailed, setOlderFailed] = useState(false);
  // Set synchronously, unlike state: the observer can report twice before a
  // render, and a calendar jump rebuilds the pages from a snapshot that a
  // concurrent load would duplicate.
  const busy = useRef(false);
  // A day chosen in the calendar, scrolled to once it is rendered.
  const [jumpTarget, setJumpTarget] = useState<string | null>(null);
  // One request per older slice, started as soon as the slice before it has
  // landed, so scrolling down usually finds it ready.
  const requests = useRef(new Map<string, Promise<FeedPage>>());
  const fetchOlder = useCallback((cursor: OlderCursor): Promise<FeedPage> => {
    const key = cursorKey(cursor);
    let request = requests.current.get(key);
    if (!request) {
      request = getOlderParliamentFeed(...cursor);
      requests.current.set(key, request);
      // A failed request is not kept, so a retry asks again.
      request.catch(() => requests.current.delete(key));
    }
    return request;
  }, []);

  // A link's land param wins; otherwise restore this device's last choice.
  useEffect(() => {
    if (initialStates === undefined) {
      setStates(storedStates());
    }
  }, [initialStates]);

  const digests = useMemo(() => digestsIn(pages, locale), [pages, locale]);
  // The server already cut the stored slices; only previews need a window.
  const lists = useMemo(
    () =>
      feedLists(
        digests,
        parliamentsFor(states),
        windowedDigests(previewDigests ?? []),
      ),
    [digests, previewDigests, states],
  );
  const days = useMemo(
    () =>
      rankFeed(
        buildFeed(lists, null).filter((d) => !isPendingDay(d)),
        filter,
      ),
    [lists, filter],
  );
  const waitingEditions = useMemo(
    () =>
      lists
        .flat()
        .filter((d) => d.parliament === 'bundestag' && isWaitingDigest(d))
        .map((d) => ({
          date: d.date,
          protocols: (d.session?.protocols ?? []).map((p) => p.protocol_id),
        })),
    [lists],
  );
  // A filter can leave a day with nothing to show; it is left out rather
  // than kept as an empty gap.
  const visibleDays = days.filter((d) => d.hot || d.blocks.length > 0);
  const older = olderCursors(pages, parliamentsFor(states));

  // Prefetch the next slices; a failure surfaces only once they are needed.
  useEffect(() => {
    if (olderFailed) {
      return;
    }
    for (const cursor of olderCursors(pages, parliamentsFor(states))) {
      fetchOlder(cursor).catch(() => {});
    }
  }, [pages, states, olderFailed, fetchOlder]);

  useEffect(() => {
    if (!jumpTarget) {
      return;
    }
    const section = document.getElementById(`tag-${jumpTarget}`);
    if (section) {
      section.scrollIntoView({ behavior: 'smooth', block: 'start' });
      // Keyboard and screen reader users land on the day too.
      section.focus({ preventScroll: true });
      setJumpTarget(null);
    } else if (!isDefaultFilter(filter)) {
      // The filter hides the day; it is back on the next render.
      setFilter(DEFAULT_FILTER);
      syncUrl({ states, filter: DEFAULT_FILTER, item: openKey });
    } else {
      setJumpTarget(null);
    }
  }, [jumpTarget, days, filter, states, openKey]);

  const loadOlder = async () => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setLoadingOlder(true);
    setOlderFailed(false);
    try {
      const loaded = await Promise.all(
        older.map(
          async (cursor) => [cursor[0], await fetchOlder(cursor)] as const,
        ),
      );
      setPages((current) => appendPages(current, loaded));
    } catch {
      toast.error(t('olderFailed'));
      setOlderFailed(true);
    } finally {
      busy.current = false;
      setLoadingOlder(false);
    }
  };
  const olderRef = useNearViewport(
    loadOlder,
    older.length > 0 && !olderFailed,
    pages,
  );

  const allDigests = useMemo(() => lists.flat(), [lists]);
  // Only for opening a shared item the loaded slices do not reach; the feed
  // itself never shows it out of order.
  // An item restored from the URL (Back from the chat page) may lie in a
  // day the remounted feed has not loaded again.
  const [restoredDay, setRestoredDay] = useState<ParliamentFeed | null>(null);
  const linkedDigests = useMemo(
    () =>
      [linkedDay, restoredDay].flatMap((day) =>
        day ? feedToDigests(day, locale) : [],
      ),
    [linkedDay, restoredDay, locale],
  );
  const openItem = openKey
    ? (findItem(allDigests, openKey) ??
      findItem(linkedDigests, openKey) ??
      null)
    : null;
  const missing = openKey !== null && openItem === null;
  useEffect(() => {
    if (!missing || !openKey) return;
    let live = true;
    getLinkedFeedDay(openKey)
      .then((day) => {
        if (live && day) setRestoredDay(day);
      })
      // Offline: the feed stays as it is, as with any closed item.
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [missing, openKey]);
  // A linked item may lie outside the loaded days; its heat is then ranked
  // within its own day.
  const openHeat = [
    ...days,
    ...rankFeed(buildFeed([linkedDigests], null), DEFAULT_FILTER),
  ]
    .map((d) => (openItem ? d.heat.get(openItem.key) : undefined))
    .find((h) => h !== undefined);

  useEffect(() => {
    setDepth(trailDepth(window.history.state));
    // The URL names the open item, or none: a feed restored by the router
    // (Back from the chat page) would show the state it was left in.
    setOpenKey(new URL(window.location.href).searchParams.get(ITEM_PARAM));
    const onPop = (event: PopStateEvent) => {
      backPending.current = false;
      setDepth(trailDepth(event.state));
      setOpenKey(new URL(window.location.href).searchParams.get(ITEM_PARAM));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const view: View = { states, filter, item: openKey };
  const changeStates = (next: StateSelection) => {
    setStates(next);
    storeStates(next);
    syncUrl({ ...view, states: next });
  };
  /** Show a sitting day from the calendar: load older slices until one
   * holds it, select the Bundestag and lift the filter if either hides it,
   * then scroll to it. */
  const jumpToDay = async (date: string) => {
    if (busy.current) {
      toast.info(t('olderStillLoading'));
      return;
    }
    busy.current = true;
    const loaded = [...pages.bundestag];
    try {
      for (
        let last = loaded.at(-1);
        last?.from && last.hasOlder && date < last.from;
        last = loaded.at(-1)
      ) {
        loaded.push(await fetchOlder(['bundestag', last.from]));
      }
    } catch {
      toast.error(t('dayFailed'));
      return;
    } finally {
      busy.current = false;
    }
    setPages((current) => ({ ...current, bundestag: loaded }));
    if (!states.includes(BUNDESTAG)) {
      changeStates([BUNDESTAG, ...states]);
    }
    setJumpTarget(date);
  };

  // A shared day, once. It runs in the first commit, before the scroll
  // observer can report, so its load holds `busy` rather than losing to it.
  // A shared item wins: the link opens that instead.
  const jumpRef = useRef(jumpToDay);
  jumpRef.current = jumpToDay;
  const sharedDayJumped = useRef(false);
  useEffect(() => {
    if (sharedDayJumped.current || !initialDay || initialItem) {
      return;
    }
    sharedDayJumped.current = true;
    void jumpRef.current(landingDay(initialDay, editionDates) ?? initialDay);
  }, [initialDay, initialItem, editionDates]);

  const changeFilter = (next: FeedFilter) => {
    setFilter(next);
    syncUrl({ ...view, filter: next });
  };
  const open = (key: string | null) => {
    setOpenKey(key);
    syncUrl({ ...view, item: key });
  };
  // Items opened from within another item, each one a history entry.
  const openFromItem = (key: string) => {
    if (!findItem(allDigests, key) && !findItem(linkedDigests, key)) {
      return false;
    }
    const url = new URL(window.location.href);
    url.searchParams.set(ITEM_PARAM, key);
    const state = deeperState(window.history.state);
    window.history.pushState(state, '', url);
    setDepth(trailDepth(state));
    setOpenKey(key);
    return true;
  };
  const close = () => {
    if (backPending.current) {
      return;
    }
    if (depth > 0) {
      backPending.current = true;
      window.history.back();
    } else {
      open(null);
    }
  };

  return (
    <GlossaryProvider entries={glossary}>
      <FeedChatProvider openItemId={openKey}>
        <OpenFeedItemContext.Provider value={openFromItem}>
          <div className="flex flex-col gap-4 pt-4">
            {/* The page's one h1, for search engines and screen readers; on
                screen the header names the page. */}
            <h1 className="sr-only">{t('pageHeading')}</h1>
            <FilterBar>
              {(onOpenChange) => (
                <>
                  <div className="min-w-0 flex-1">
                    <ParliamentSelector
                      states={states}
                      onChange={changeStates}
                      calendar={calendar}
                      editionDates={editionDates}
                      waitingEditions={waitingEditions}
                      onJumpToDay={jumpToDay}
                      onOpenChange={onOpenChange}
                    />
                  </div>
                  <FeedFilters
                    filter={filter}
                    onChange={changeFilter}
                    onOpenChange={onOpenChange}
                  />
                </>
              )}
            </FilterBar>

            <AiDisclaimer
              variant="feed"
              className={cn('-mt-2 mb-0 text-start text-[13px]', MUTED_TEXT)}
            />

            {stimmtsContent && (
              <StimmtsFeedCard
                initialStatus={stimmtsStatus}
                content={stimmtsContent}
              />
            )}
            <StimmtsFeedbackCard />

            <div className="flex flex-col gap-12 pt-2">
              {visibleDays.length === 0 ? (
                <p className={cn('py-12 text-center text-[15px]', MUTED_TEXT)}>
                  {t('empty')}
                </p>
              ) : (
                visibleDays.map((day) => (
                  <DailyDaySection
                    key={day.date}
                    day={day}
                    onOpen={(item) => open(item.key)}
                  />
                ))
              )}
              {older.length > 0 && (
                <div
                  ref={olderRef}
                  aria-live="polite"
                  className="flex min-h-10 items-center justify-center"
                >
                  {olderFailed ? (
                    <button
                      type="button"
                      onClick={loadOlder}
                      className={cn(
                        'h-10 rounded-lg border border-[var(--daily-border)] px-4 text-[15px] transition-colors hover:bg-[var(--daily-surface)]',
                        MUTED_TEXT,
                        FOCUS_RING,
                      )}
                    >
                      {t('retry')}
                    </button>
                  ) : (
                    loadingOlder && <DaySkeleton />
                  )}
                </div>
              )}
            </div>

            {/* The open item has its own ask bar. */}
            {FEED_CHAT_ENABLED && !openItem && (
              <FeedAskBar className="sticky bottom-0 z-30 -mx-2 mt-4 md:hidden" />
            )}
            {FEED_CHAT_ENABLED && <HeaderAsk />}

            <DailyDetailDialog
              item={openItem}
              heat={openHeat}
              onClose={close}
              backToItem={depth > 0}
              opinionsEnabled={opinionsEnabled}
            />
          </div>
        </OpenFeedItemContext.Provider>
      </FeedChatProvider>
    </GlossaryProvider>
  );
}

export default DailyFeed;
