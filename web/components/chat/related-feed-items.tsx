'use client';

import { type FeedPick, feedPicks } from '@/lib/chat-feed';
import { ANSWER_LABELS, type AnswerLanguage } from '@/lib/chat-language';
import { getFeedItem } from '@/lib/firebase/firebase';
import type { FeedItem } from '@/lib/firebase/firebase.types';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import FeedPickThumb from './feed-pick-thumb';
import { useLeaveForFeed } from './use-leave-for-feed';
import { usePickMeta } from './use-pick-meta';

type Related = { item: FeedItem; pick: FeedPick };

/** Whether a row can scroll further left or right, kept current. */
function useScrollEnds(count: number) {
  const ref = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ start: true, end: true });
  const update = useCallback(() => {
    const row = ref.current;
    if (!row) return;
    // A pixel of slack: scrollLeft can land on a fraction at the end.
    setEnds({
      start: row.scrollLeft <= 1,
      end: row.scrollLeft + row.clientWidth >= row.scrollWidth - 1,
    });
  }, []);
  useEffect(() => {
    const row = ref.current;
    if (!row || count === 0) return;
    update();
    row.addEventListener('scroll', update, { passive: true });
    const resize = new ResizeObserver(update);
    resize.observe(row);
    return () => {
      row.removeEventListener('scroll', update);
      resize.disconnect();
    };
  }, [count, update]);
  const step = (direction: 1 | -1) => {
    const row = ref.current;
    const card = row?.firstElementChild;
    if (!row || !card) return;
    const gap = Number.parseFloat(getComputedStyle(row).columnGap) || 0;
    row.scrollBy({
      left: direction * (card.getBoundingClientRect().width + gap),
      behavior: 'smooth',
    });
  };
  return { ref, ends, step };
}

// Mouse users only: touch scrolls the row by swiping.
const ARROW =
  'absolute top-[calc(50%-0.25rem)] z-10 hidden size-9 -translate-y-1/2 items-center justify-center rounded-full border bg-background shadow-md transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:fine)]:flex';

/** Feed items matching a question, as a row under its answer. The answer
 * does not draw on them; they are a way into the feed. The heading follows
 * the answer's language, the cards and controls the page's. */
function RelatedFeedItems({
  ids,
  language = 'de',
}: {
  ids?: string[];
  language?: AnswerLanguage;
}) {
  const t = useTranslations('generalChat.related');
  const locale = useLocale();
  const pickMeta = usePickMeta();
  const [related, setRelated] = useState<Related[]>([]);
  const leave = useLeaveForFeed();
  const row = useScrollEnds(related.length);
  const key = ids?.join(',') ?? '';

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    Promise.all(
      key.split(',').map((id) => getFeedItem(id).catch(() => null)),
    ).then((found) => {
      if (cancelled) return;
      // One at a time: feedPicks sorts by date; the backend's relevance
      // order stays.
      setRelated(
        found.flatMap((item) =>
          item ? feedPicks([item], locale).map((pick) => ({ item, pick })) : [],
        ),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [key, locale]);

  if (related.length === 0) return null;

  return (
    <section
      aria-label={ANSWER_LABELS[language].related}
      className="flex flex-col gap-2"
    >
      <h3 className="text-sm font-semibold text-muted-foreground">
        {ANSWER_LABELS[language].related}
      </h3>
      <div className="relative">
        {!row.ends.start && (
          <button
            type="button"
            aria-label={t('previous')}
            onClick={() => row.step(-1)}
            className={`${ARROW} -left-3`}
          >
            <ChevronLeftIcon className="size-4" aria-hidden />
          </button>
        )}
        <ul
          ref={row.ref}
          className="-mx-3 flex snap-x gap-3 overflow-x-auto px-3 pb-1 md:mx-0 md:px-0"
        >
          {related.map(({ item, pick }) => (
            <li key={pick.id} className="w-56 shrink-0 snap-start">
              <button
                type="button"
                onClick={() => leave.openItem(item)}
                className="flex size-full flex-col overflow-hidden rounded-xl border bg-background text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <FeedPickThumb pick={pick} className="w-full rounded-none" />
                <span className="flex flex-col gap-0.5 p-2.5">
                  <span className="text-xs text-muted-foreground">
                    {pickMeta(pick)}
                  </span>
                  <span className="line-clamp-3 text-sm font-semibold leading-snug">
                    {pick.headline}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {!row.ends.end && (
          <button
            type="button"
            aria-label={t('next')}
            onClick={() => row.step(1)}
            className={`${ARROW} -right-3`}
          >
            <ChevronRightIcon className="size-4" aria-hidden />
          </button>
        )}
      </div>
    </section>
  );
}

export default RelatedFeedItems;
