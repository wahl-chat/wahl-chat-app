'use client';

import { Checkbox } from '@/components/ui/checkbox';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from '@/components/ui/drawer';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  DEFAULT_FILTER,
  FEED_KINDS,
  type FeedFilter,
  type FeedKind,
  activeFilterCount,
} from '@/lib/daily/filter';
import { DAILY_THEME_CLASSES } from '@/lib/daily/fonts';
import {
  BUNDESTAG,
  DAILY_STATES,
  DEFAULT_SELECTION,
  type StateSelection,
  splitSelection,
} from '@/lib/daily/region';
import {
  type WaitingDay,
  berlinToday,
  sittingStatus,
  waitingDays,
} from '@/lib/daily/sitting-calendar';
import { DAILY_TOPIC_KEYS, topicKey } from '@/lib/daily/topics';
import type { SittingCalendar } from '@/lib/firebase/firebase.types';
import { useIsDesktop } from '@/lib/hooks/use-is-desktop';
import { cn } from '@/lib/utils';
import {
  CheckIcon,
  ChevronDownIcon,
  type LucideIcon,
  MessageCircleIcon,
  SlidersHorizontalIcon,
  VoteIcon,
} from 'lucide-react';
import { type Messages, useTranslations } from 'next-intl';
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { FOCUS_RING, MUTED_TEXT, PILL, PILL_ACTIVE } from './card-styles';
import {
  SittingCalendarPanel,
  useCalendarFormat,
  useStatusWords,
} from './sitting-calendar';
import TopicChip from './topic-chip';

const CHECKBOX =
  'size-[22px] rounded-md border-2 border-[var(--daily-muted)] data-[state=checked]:border-[var(--daily-ink)] data-[state=checked]:bg-[var(--daily-ink)] data-[state=checked]:text-[var(--daily-canvas)]';

/** Saved for later, not shown yet: the tick is outlined, never filled. */
const CHECKBOX_SAVED =
  'data-[state=checked]:bg-transparent data-[state=checked]:text-[var(--daily-ink)]';

const ROW = 'flex min-h-11 w-full items-center gap-3 text-start text-[15px]';

type ParliamentCode = keyof Messages['feed']['parliaments'];

/** The name of a selection code: the Bundestag's or a Land's. */
export function useParliamentName(): (code: string) => string {
  const t = useTranslations('feed.parliaments');
  return (code) => t(code as ParliamentCode);
}

/** Dims the feed behind an open filter panel while leaving it visible. */
function PanelBackdrop() {
  return (
    <div
      aria-hidden
      className="fixed inset-x-0 bottom-0 top-[var(--header-height)] z-20 bg-white/60 dark:bg-black/50"
    />
  );
}

/** "Zurücksetzen" and "Fertig". A hint says why "Fertig" cannot apply the
 * draft yet. */
function PanelFooter({
  onReset,
  onDone,
  hint,
}: {
  onReset: () => void;
  onDone: () => void;
  hint: string | null;
}) {
  const t = useTranslations('feed');
  return (
    <div className="flex items-center justify-between border-t border-[var(--daily-border)] p-3">
      <button
        type="button"
        onClick={onReset}
        className={cn(
          FOCUS_RING,
          'min-h-10 rounded-lg px-1 text-[15px]',
          MUTED_TEXT,
        )}
      >
        {t('reset')}
      </button>
      {hint && <span className={cn('text-[13px]', MUTED_TEXT)}>{hint}</span>}
      <button
        type="button"
        disabled={hint !== null}
        onClick={onDone}
        className={cn(
          FOCUS_RING,
          'min-h-11 rounded-lg bg-[var(--daily-ink)] px-5 text-[15px] font-semibold text-[var(--daily-canvas)] disabled:opacity-40',
        )}
      >
        {t('done')}
      </button>
    </div>
  );
}

/** A row of the panel that unfolds what belongs to it. */
function Disclosure({
  label,
  note,
  open,
  onToggle,
  children,
}: {
  label: string;
  note?: string | null;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const content = useRef<HTMLDivElement>(null);
  // Near the panel's end the content would unfold out of sight.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (open && !wasOpen.current) {
      content.current?.scrollIntoView({ block: 'nearest' });
    }
    wasOpen.current = open;
  }, [open]);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={onToggle}
        className={cn(FOCUS_RING, ROW, 'rounded-md font-medium')}
      >
        <span className="flex-1">{label}</span>
        {note && (
          <span className={cn('text-[13px] font-normal', MUTED_TEXT)}>
            {note}
          </span>
        )}
        <ChevronDownIcon
          aria-hidden
          className={cn(
            'size-4 shrink-0 transition-transform motion-reduce:transition-none',
            MUTED_TEXT,
            open && 'rotate-180',
          )}
        />
      </button>
      <div id={id} ref={content} hidden={!open}>
        {children}
      </div>
    </div>
  );
}

function ParliamentRow({
  code,
  checked,
  disabled,
  saved = false,
  onToggle,
}: {
  code: string;
  checked: boolean;
  disabled?: boolean;
  /** Not covered yet: a tick saves it for later. */
  saved?: boolean;
  onToggle: (code: string, checked: boolean) => void;
}) {
  const parliamentName = useParliamentName();
  const id = `parliament-${code}`;
  return (
    <div className={ROW}>
      <Checkbox
        id={id}
        className={cn(
          CHECKBOX,
          'disabled:opacity-100',
          saved && CHECKBOX_SAVED,
        )}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onToggle(code, next === true)}
      />
      <label
        htmlFor={id}
        className="flex min-w-0 flex-1 items-center self-stretch"
      >
        {parliamentName(code)}
      </label>
    </div>
  );
}

/**
 * The Bundestag, and the Länder. A Land whose Landtag the feed covers joins
 * the feed; the others can be saved for later and stay folded away.
 */
function ParliamentSection({
  draft,
  onToggle,
}: {
  draft: string[];
  onToggle: (code: string, checked: boolean) => void;
}) {
  const t = useTranslations('feed');
  const { states, saved } = splitSelection(draft);
  const codes = Object.keys(DAILY_STATES);
  const covered = codes.filter((code) => DAILY_STATES[code].parliament);
  const upcoming = codes.filter((code) => !DAILY_STATES[code].parliament);
  const [open, setOpen] = useState(false);
  return (
    <section className="px-4 py-2.5">
      <h3 className={cn('text-[13px] font-semibold', MUTED_TEXT)}>
        {t('parliamentsLabel')}
      </h3>
      {[BUNDESTAG, ...covered].map((code) => (
        <ParliamentRow
          key={code}
          code={code}
          checked={draft.includes(code)}
          // The last one left: without it the feed would be empty.
          disabled={states.length === 1 && states[0] === code}
          onToggle={onToggle}
        />
      ))}
      {upcoming.length > 0 && (
        <Disclosure
          label={t('states')}
          note={
            saved.length > 0 ? t('statesSaved', { count: saved.length }) : null
          }
          open={open}
          onToggle={() => setOpen((current) => !current)}
        >
          <p className={cn('pb-2 text-[13px] leading-snug', MUTED_TEXT)}>
            {t('statesNote')}
          </p>
          <div className="grid gap-x-3 md:grid-cols-2">
            {upcoming.map((code) => (
              <ParliamentRow
                key={code}
                code={code}
                checked={draft.includes(code)}
                saved
                onToggle={onToggle}
              />
            ))}
          </div>
        </Disclosure>
      )}
    </section>
  );
}

/** Whether the sticky element has reached its stuck position under the
 * header, so it can draw the line that separates it from the feed below. */
function useStuck(ref: RefObject<HTMLElement | null>): boolean {
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) {
      return;
    }
    let frame = 0;
    const check = () => {
      frame = 0;
      const top = Number.parseFloat(getComputedStyle(el).top) || 0;
      setStuck(
        window.scrollY > 0 && el.getBoundingClientRect().top <= top + 0.5,
      );
    };
    const onScroll = () => {
      if (!frame) {
        frame = requestAnimationFrame(check);
      }
    };
    check();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [ref]);
  return stuck;
}

/** Below this, a scroll counts as jitter, not as a direction. */
const SCROLL_SLACK_PX = 6;

/**
 * Whether the page was last scrolled down. `reveal` reads as a scroll up, for
 * when something other than scrolling, like keyboard focus, needs the bar.
 */
function useScrollingDown(): [boolean, () => void] {
  const [down, setDown] = useState(false);
  useEffect(() => {
    // Rubber-band overscroll reports negative offsets; they are the top.
    let last = Math.max(window.scrollY, 0);
    let frame = 0;
    const check = () => {
      frame = 0;
      const y = Math.max(window.scrollY, 0);
      if (Math.abs(y - last) < SCROLL_SLACK_PX) {
        return;
      }
      setDown(y > last);
      last = y;
    };
    const onScroll = () => {
      if (!frame) {
        frame = requestAnimationFrame(check);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);
  return [down, () => setDown(false)];
}

const KIND_ICONS: Record<FeedKind, LucideIcon> = {
  debate: MessageCircleIcon,
  vote: VoteIcon,
};

/** "Gesundheit, Klima, nur Abstimmungen", as the active filter reads. */
export function useFilterSummary(): (filter: FeedFilter) => string {
  const t = useTranslations('feed');
  const tTopics = useTranslations('topics');
  return (filter) => {
    const parts = filter.topics.map((topic) =>
      tTopics(`${topicKey(topic)}.short`),
    );
    if (filter.kinds.length === 1) {
      parts.push(t(`kinds.only.${filter.kinds[0]}`));
    }
    return parts.join(', ');
  };
}

function FilterSection({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2.5 px-4 py-3.5">
      <span id={id} className={cn('text-[13px] font-semibold', MUTED_TEXT)}>
        {label}
      </span>
      <div role="group" aria-labelledby={id} className="flex flex-wrap gap-1.5">
        {children}
      </div>
    </div>
  );
}

/** The parliaments the feed follows and when their next news comes. */
export function FeedStatus({
  states,
  status,
  className,
}: {
  states: StateSelection;
  status: string | null;
  className?: string;
}) {
  const parliamentName = useParliamentName();
  return (
    <span className={cn('min-w-0', className)}>
      <span className="truncate font-semibold text-[var(--daily-ink)]">
        {states.map(parliamentName).join(' + ')}
      </span>
      {status && (
        <span
          className={cn('truncate text-[12px] md:text-[13px]', MUTED_TEXT)}
          // Decided by today's date, which the cached page may be behind on.
          suppressHydrationWarning
        >
          {status}
        </span>
      )}
    </span>
  );
}

/** When the Bundestag's next news comes; nothing for a Landtag alone. */
export function useSittingStatus(
  states: StateSelection,
  calendar: SittingCalendar | null,
  editionDates: readonly string[],
  waitingEditions: readonly WaitingDay[],
): string | null {
  const words = useStatusWords();
  const format = useCalendarFormat();
  const [today] = useState(berlinToday);
  if (!states.includes(BUNDESTAG)) {
    return null;
  }
  const waiting = waitingDays(calendar, editionDates, waitingEditions, today);
  return sittingStatus(calendar, today, waiting, words, format);
}

export type FeedChoice = {
  states: StateSelection;
  /** Länder kept for when their Landtag is covered. */
  saved: string[];
  filter: FeedFilter;
};

/**
 * "Mein Feed": parliaments, topics, and debates or votes, behind one button.
 * On a phone the whole row is the button and the panel comes up from the
 * bottom; from md up it is a pill and the panel hangs under it. Changes are
 * staged and applied on "Fertig", so the feed does not reshuffle on every
 * tick. At least one parliament and one kind stay chosen, or the feed would
 * be empty by choice; no topic means every topic.
 */
export function FeedSettings({
  choice,
  onChange,
  status,
  calendar = null,
  editionDates = [],
  onJumpToDay,
  onOpenChange,
}: {
  choice: FeedChoice;
  onChange: (choice: FeedChoice) => void;
  status: string | null;
  calendar?: SittingCalendar | null;
  editionDates?: readonly string[];
  /** A sitting day whose content is online was chosen in the calendar. */
  onJumpToDay?: (date: string) => void;
  onOpenChange?: (open: boolean) => void;
}) {
  const t = useTranslations('feed');
  const isDesktop = useIsDesktop();
  const [open, setOpen] = useState(false);
  const count = activeFilterCount(choice.filter);
  // Closing for a jump into the feed: focus goes to the day, not back here.
  const jumping = useRef(false);
  const keepFocus = (event: Event) => {
    if (jumping.current) {
      event.preventDefault();
      jumping.current = false;
    }
  };

  const openChange = (next: boolean) => {
    if (next === open) {
      return;
    }
    setOpen(next);
    onOpenChange?.(next);
  };
  // Mounted on every open, so it always starts from the applied choice.
  const panel = (
    <FeedSettingsPanel
      choice={choice}
      calendar={calendar}
      editionDates={editionDates}
      onDone={(next) => {
        onChange(next);
        openChange(false);
      }}
      onJumpToDay={(date) => {
        jumping.current = true;
        openChange(false);
        onJumpToDay?.(date);
      }}
    />
  );
  const countLabel = count > 0 ? t('filterActive', { count }) : null;

  return (
    <>
      <Popover open={open && isDesktop} onOpenChange={openChange}>
        {open && isDesktop && <PanelBackdrop />}
        <PopoverTrigger
          aria-haspopup="dialog"
          aria-expanded={open}
          className={cn(
            FOCUS_RING,
            'relative flex min-h-12 w-full min-w-0 items-center justify-between gap-3 rounded-lg text-start md:z-[25] md:w-auto md:shrink-0 md:rounded-full md:bg-[var(--daily-canvas)]',
            // 2px when open: a 1px line looks thinner on the round ends than on the
            // straight edges. The padding gives up that pixel, so nothing moves.
            open
              ? 'md:border-2 md:border-[var(--daily-ink)] md:px-[15px]'
              : 'md:border md:border-[var(--daily-border)] md:px-4',
          )}
        >
          <FeedStatus
            states={choice.states}
            status={status}
            className="flex flex-col text-base leading-snug md:hidden"
          />
          <span className="flex shrink-0 items-center gap-2 text-[14px] font-semibold md:text-[15px]">
            <SlidersHorizontalIcon aria-hidden className="size-[18px]" />
            {t('filter')}
            {count > 0 && (
              <span
                aria-hidden
                className="flex size-5 items-center justify-center rounded-full bg-[var(--daily-ink)] text-[12px] text-[var(--daily-canvas)]"
              >
                {count}
              </span>
            )}
            {countLabel && <span className="sr-only">, {countLabel}</span>}
            <ChevronDownIcon
              aria-hidden
              className={cn(
                'hidden size-4 transition-transform motion-reduce:transition-none md:block',
                MUTED_TEXT,
                open && 'rotate-180',
              )}
            />
          </span>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          sideOffset={8}
          collisionPadding={12}
          aria-label={t('myFeed')}
          onCloseAutoFocus={keepFocus}
          className={cn(
            DAILY_THEME_CLASSES,
            'flex max-h-[min(var(--radix-popover-content-available-height),40rem)] w-[460px] flex-col overflow-hidden rounded-2xl border-[var(--daily-border)] bg-[var(--daily-canvas)] p-0 text-[var(--daily-ink)] shadow-xl',
          )}
        >
          <h2 className="px-4 pb-1 pt-4 text-lg font-bold">{t('myFeed')}</h2>
          {panel}
        </PopoverContent>
      </Popover>
      <Drawer open={open && !isDesktop} onOpenChange={openChange}>
        <DrawerContent
          onCloseAutoFocus={keepFocus}
          className={cn(
            DAILY_THEME_CLASSES,
            'max-h-[92dvh] rounded-t-[20px] border-[var(--daily-border)] bg-[var(--daily-canvas)] text-[var(--daily-ink)]',
          )}
        >
          <DrawerTitle className="px-4 pb-1 pt-3 text-xl font-bold">
            {t('myFeed')}
          </DrawerTitle>
          <DrawerDescription className="sr-only">
            {t('myFeedDescription')}
          </DrawerDescription>
          {panel}
        </DrawerContent>
      </Drawer>
    </>
  );
}

function FeedSettingsPanel({
  choice,
  calendar,
  editionDates,
  onDone,
  onJumpToDay,
}: {
  choice: FeedChoice;
  calendar: SittingCalendar | null;
  editionDates: readonly string[];
  onDone: (choice: FeedChoice) => void;
  onJumpToDay: (date: string) => void;
}) {
  const t = useTranslations('feed');
  const [parliaments, setParliaments] = useState([
    ...choice.states,
    ...choice.saved,
  ]);
  const [filter, setFilter] = useState(choice.filter);
  const [calendarOpen, setCalendarOpen] = useState(false);

  const toggleParliament = (code: string, checked: boolean) =>
    setParliaments((current) =>
      checked ? [...current, code] : current.filter((c) => c !== code),
    );
  const toggleTopic = (topic: string) =>
    setFilter((current) => ({
      ...current,
      topics: current.topics.includes(topic)
        ? current.topics.filter((t) => t !== topic)
        : [...current.topics, topic],
    }));
  const toggleKind = (kind: FeedKind) =>
    setFilter((current) => ({
      ...current,
      kinds: FEED_KINDS.filter((k) =>
        k === kind ? !current.kinds.includes(k) : current.kinds.includes(k),
      ),
    }));

  return (
    <>
      <div className="min-h-0 flex-1 divide-y divide-[var(--daily-border)] overflow-y-auto overscroll-contain">
        <ParliamentSection draft={parliaments} onToggle={toggleParliament} />
        <FilterSection label={t('topics')}>
          <button
            type="button"
            aria-pressed={filter.topics.length === 0}
            onClick={() => setFilter((current) => ({ ...current, topics: [] }))}
            className={cn(
              PILL,
              FOCUS_RING,
              filter.topics.length === 0 && PILL_ACTIVE,
            )}
          >
            {t('allTopics')}
            {filter.topics.length === 0 && (
              <CheckIcon aria-hidden className="size-3.5" />
            )}
          </button>
          {DAILY_TOPIC_KEYS.map((topic) => (
            <TopicChip
              key={topic}
              topic={topic}
              active={filter.topics.includes(topic)}
              onClick={() => toggleTopic(topic)}
            />
          ))}
        </FilterSection>
        <FilterSection label={t('contents')}>
          {FEED_KINDS.map((kind) => {
            const Icon = KIND_ICONS[kind];
            const active = filter.kinds.includes(kind);
            return (
              <button
                key={kind}
                type="button"
                aria-pressed={active}
                onClick={() => toggleKind(kind)}
                className={cn(PILL, FOCUS_RING, active && PILL_ACTIVE)}
              >
                <Icon aria-hidden className="size-4" />
                {t(`kinds.${kind}`)}
                {active && <CheckIcon aria-hidden className="size-3.5" />}
              </button>
            );
          })}
        </FilterSection>
        {calendar && (
          <div className="px-4 py-1.5">
            <Disclosure
              label={t('sittingCalendar')}
              open={calendarOpen}
              onToggle={() => setCalendarOpen((current) => !current)}
            >
              <div className="pb-3">
                <SittingCalendarPanel
                  calendar={calendar}
                  editionDates={editionDates}
                  onJumpToDay={onJumpToDay}
                />
              </div>
            </Disclosure>
          </div>
        )}
      </div>
      <PanelFooter
        onReset={() => {
          // Länder saved for later filter nothing, so they stay.
          setParliaments((current) => [
            ...DEFAULT_SELECTION,
            ...splitSelection(current).saved,
          ]);
          setFilter(DEFAULT_FILTER);
        }}
        hint={filter.kinds.length === 0 ? t('pickOne') : null}
        onDone={() => onDone({ ...splitSelection(parliaments), filter })}
      />
    </>
  );
}

/**
 * The filter button, and on wide screens the ask field beside it, in one row
 * that stays under the header. Scrolling down slides it away to give the feed
 * the room; any scroll up brings it back. It stays while the panel is open or
 * a question is being written, so neither slides off mid-use.
 */
export function FilterBar({
  children,
}: {
  children: (onBusyChange: (busy: boolean) => void) => ReactNode;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const stuck = useStuck(bar);
  const [scrollingDown, reveal] = useScrollingDown();
  const [busyCount, setBusyCount] = useState(0);
  const onBusyChange = useCallback(
    (busy: boolean) => setBusyCount((n) => Math.max(0, n + (busy ? 1 : -1))),
    [],
  );
  const hidden = stuck && scrollingDown && busyCount === 0;

  return (
    // z-[25] keeps the open panel's backdrop (z-20 inside the bar) above the
    // feed, and the bar under the header (z-30) when it slides away. The
    // transform is set only while hidden: a transformed bar would become the
    // containing block of that fixed backdrop.
    <div
      ref={bar}
      onFocusCapture={reveal}
      className={cn(
        'sticky top-[var(--header-height)] z-[25] -mx-4 flex gap-2 border-b bg-[var(--daily-canvas)] px-4 py-2 motion-safe:transition-transform motion-safe:duration-200',
        stuck ? 'border-[var(--daily-border)]' : 'border-transparent',
        hidden && '-translate-y-full',
      )}
    >
      {children(onBusyChange)}
    </div>
  );
}
