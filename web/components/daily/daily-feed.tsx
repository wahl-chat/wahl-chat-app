'use client';

import AiDisclaimer from '@/components/legal/ai-disclaimer';
import type { Locale } from '@/i18n/locales';
import { browserStorage } from '@/lib/browser-storage';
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
  type StateSelection,
  parliamentsFor,
  readSelection,
  storeSaved,
  storeStates,
} from '@/lib/daily/region';
import { landingDay } from '@/lib/daily/share';
import { TOPICS_PARAM } from '@/lib/daily/topics';
import {
  getFeedItemIn,
  getLinkedFeedDayIn,
  getOlderParliamentFeed,
} from '@/lib/firebase/firebase-server';
import type {
  DailyDigest,
  DigestParliamentId,
  FeedItem,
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
import { FOCUS_RING, META_TEXT, MUTED_TEXT } from './card-styles';
import DailyDaySection from './daily-day-section';
import { DailyDetailDialog } from './daily-detail-dialog';
import {
  type FeedChoice,
  FeedSettings,
  FeedStatus,
  FilterBar,
  useFilterSummary,
  useParliamentName,
  useSittingStatus,
} from './daily-filters';
import DaySkeleton from './day-skeleton';
import { FeedAskBar, FeedAskField, FeedChatProvider } from './feed-chat';
import { OpenFeedItemContext } from './feed-nav';
import { GlossaryProvider } from './glossary-text';
import { LanguageHint } from './language-hint';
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
  /** Whether English may be offered; embedded pages switch no language. */
  languageHintEnabled?: boolean;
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
  languageHintEnabled = false,
  stimmtsStatus = { enabled: false },
  stimmtsContent = null,
}: Props) {
  // The items come in the page's language; a switch renders the page again.
  const locale = useLocale();
  const t = useTranslations('feed');
  const parliamentName = useParliamentName();
  const filterSummary = useFilterSummary();
  const [states, setStates] = useState<StateSelection>(
    initialStates ?? DEFAULT_SELECTION,
  );
  // Länder saved until their Landtag is covered; on this device only.
  const [saved, setSaved] = useState<string[]>([]);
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
  const fetchOlder = useCallback(
    (cursor: OlderCursor): Promise<FeedPage> => {
      const key = cursorKey(cursor);
      let request = requests.current.get(key);
      if (!request) {
        request = getOlderParliamentFeed(...cursor, locale);
        requests.current.set(key, request);
        // A failed request is not kept, so a retry asks again.
        request.catch(() => requests.current.delete(key));
      }
      return request;
    },
    [locale],
  );

  // A link's land param wins; otherwise restore this device's last choice.
  useEffect(() => {
    const stored = readSelection(browserStorage());
    setSaved(stored.saved);
    if (initialStates === undefined) {
      setStates(stored.states);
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
  const status = useSittingStatus(
    states,
    calendar,
    editionDates,
    waitingEditions,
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
    getLinkedFeedDayIn(openKey, locale)
      .then((day) => {
        if (live && day) setRestoredDay(day);
      })
      // Offline: the feed stays as it is, as with any closed item.
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [missing, openKey, locale]);
  // The list holds each item cut to its card (`forList`); the detail reads
  // the whole item in the page's language when it opens.
  const [wholeItems, setWholeItems] = useState<Record<string, FeedItem>>({});
  const [wholeFailed, setWholeFailed] = useState(false);
  const [wholeAttempt, setWholeAttempt] = useState(0);
  const wholeKey = openKey && `${locale}:${openKey}`;
  const whole = wholeKey ? wholeItems[wholeKey] : undefined;
  const openStored = useMemo(
    () =>
      openKey
        ? [
            ...Object.values(pages).flatMap((list) =>
              list.flatMap((page) => page.items),
            ),
            ...(linkedDay?.items ?? []),
            ...(restoredDay?.items ?? []),
          ].find((stored) => stored.id === openKey)
        : undefined,
    [openKey, pages, linkedDay, restoredDay],
  );
  const needsWhole = Boolean(openStored?.detail_omitted) && !whole;
  useEffect(() => {
    if (!needsWhole || !openKey || !wholeKey || !openStored) return;
    let live = true;
    setWholeFailed(false);
    getFeedItemIn(openKey, locale)
      .then((found) => {
        if (!live) return;
        // Gone since the list was read: the card's part is all there is.
        const item = found ?? { ...openStored, detail_omitted: undefined };
        setWholeItems((current) => ({ ...current, [wholeKey]: item }));
      })
      .catch(() => {
        if (live) setWholeFailed(true);
      });
    return () => {
      live = false;
    };
    // `wholeAttempt` asks again after a failure.
  }, [needsWhole, openKey, wholeKey, openStored, locale, wholeAttempt]);
  const detailItem = useMemo(() => {
    if (!whole || !openKey) return openItem;
    const edition = [
      ...Object.values(pages).flatMap((list) =>
        list.flatMap((page) => page.editions),
      ),
      ...(linkedDay?.editions ?? []),
      ...(restoredDay?.editions ?? []),
    ].find((e) => e.id === whole.edition_id);
    if (!edition) return openItem;
    return (
      findItem(
        feedToDigests({ editions: [edition], items: [whole] }, locale),
        openKey,
      ) ?? openItem
    );
  }, [whole, openKey, openItem, pages, linkedDay, restoredDay, locale]);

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
    storeStates(browserStorage(), next);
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
  const changeChoice = (next: FeedChoice) => {
    setStates(next.states);
    setSaved(next.saved);
    setFilter(next.filter);
    // A link's parliaments are not this reader's choice until they change them.
    if (next.states.join() !== states.join()) {
      storeStates(browserStorage(), next.states);
    }
    storeSaved(browserStorage(), next.saved);
    syncUrl({ ...view, states: next.states, filter: next.filter });
    const added = next.saved.filter((code) => !saved.includes(code));
    if (added.length > 0) {
      toast.success(
        t('stateSavedToast', { names: added.map(parliamentName).join(', ') }),
      );
    }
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
          <div className="flex flex-col gap-4 pt-1 md:pt-3">
            {/* The page's one h1, for search engines and screen readers; on
                screen the header names the page. */}
            <h1 className="sr-only">{t('pageHeading')}</h1>
            <FilterBar>
              {(onBusyChange) => (
                <>
                  {FEED_CHAT_ENABLED && (
                    <FeedAskField onBusyChange={onBusyChange} />
                  )}
                  <FeedSettings
                    choice={{ states, saved, filter }}
                    onChange={changeChoice}
                    status={status}
                    calendar={calendar}
                    editionDates={editionDates}
                    onJumpToDay={jumpToDay}
                    onOpenChange={onBusyChange}
                  />
                </>
              )}
            </FilterBar>
            <div className="-mb-2 -mt-4 flex items-center justify-between gap-4 md:-mt-2">
              {/* On a phone the filter button itself says this. */}
              <FeedStatus
                states={states}
                status={status}
                className="hidden items-baseline gap-2 text-[13px] md:flex"
              />
              <AiDisclaimer
                variant="feed"
                className={cn(META_TEXT, 'my-1.5 text-start')}
              />
            </div>
            {!isDefaultFilter(filter) && (
              <p className="-my-2 flex min-h-10 flex-wrap items-center gap-x-3 text-[14px]">
                <span>
                  {t.rich('filteredBy', {
                    summary: filterSummary(filter),
                    b: (chunks) => <b className="font-semibold">{chunks}</b>,
                  })}
                </span>
                <button
                  type="button"
                  onClick={() => changeFilter(DEFAULT_FILTER)}
                  className={cn(
                    FOCUS_RING,
                    'min-h-10 rounded font-medium underline underline-offset-4',
                  )}
                >
                  {t('reset')}
                </button>
              </p>
            )}
            {languageHintEnabled && <LanguageHint />}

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

            <DailyDetailDialog
              item={detailItem}
              heat={openHeat}
              onClose={close}
              backToItem={depth > 0}
              opinionsEnabled={opinionsEnabled}
              pending={
                needsWhole
                  ? {
                      failed: wholeFailed,
                      onRetry: () => setWholeAttempt((n) => n + 1),
                    }
                  : undefined
              }
            />
          </div>
        </OpenFeedItemContext.Provider>
      </FeedChatProvider>
    </GlossaryProvider>
  );
}

export default DailyFeed;
