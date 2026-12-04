'use client';

import { CARD_SURFACE, FOCUS_RING } from '@/components/daily/card-styles';
import { Link } from '@/i18n/navigation';
import type { DeckCard } from '@/lib/stimmts/deck';
import { shortFeedDate, voteDateShort } from '@/lib/stimmts/labels';
import { MAX_SCORE } from '@/lib/stimmts/share-image';
import { cn } from '@/lib/utils';
import { ChevronRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { Ref } from 'react';
import { useEffect, useRef, useState } from 'react';
import Stimmkarte from './stimmkarte';
import { StimmtsMark } from './stimmts-logo';

const STRIP_HEIGHT = 62;
/** Strips overlap by this much; next to the open card they part instead. */
const OVERLAP = 6;
const GAP = 12;

/** What a card's link or strip reads out: its day and its score. */
function useCardValues(card: DeckCard) {
  const locale = useLocale();
  return {
    date: voteDateShort(card.playDate, locale),
    score: card.score,
    max: MAX_SCORE,
  };
}

function OpenCard({
  card,
  linkRef,
}: {
  card: DeckCard;
  linkRef: Ref<HTMLAnchorElement>;
}) {
  const t = useTranslations('stimmts.deck');
  const values = useCardValues(card);
  return (
    <Link
      ref={linkRef}
      href={card.href}
      prefetch={false}
      aria-label={t('open', values)}
      className={cn(
        'block rounded-xl text-[var(--daily-ink)] no-underline shadow-[0_14px_30px_rgba(0,0,0,0.35)]',
        FOCUS_RING,
      )}
    >
      <Stimmkarte
        playDate={card.playDate}
        title={card.title}
        topic={card.topic}
        score={card.score}
        verdicts={card.verdicts}
        // The link, not the card, carries the border's weight here.
        className="rounded-b-none border-b-0 border-[var(--daily-muted)]"
      />
      <span
        aria-hidden
        className={cn(
          'flex items-center justify-between gap-2 rounded-b-xl border border-[var(--daily-muted)] border-t-[var(--daily-border)] bg-[var(--daily-canvas)] px-4 py-3 text-[15px] font-semibold',
        )}
      >
        {t('viewResult')}
        <ChevronRight aria-hidden className="size-[18px]" strokeWidth={2} />
      </span>
    </Link>
  );
}

function Strip({ card, onOpen }: { card: DeckCard; onOpen: () => void }) {
  const t = useTranslations('stimmts.deck');
  const locale = useLocale();
  const values = useCardValues(card);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t('unfold', values)}
      style={{ height: STRIP_HEIGHT }}
      className={cn(
        CARD_SURFACE,
        'flex w-full cursor-pointer items-center gap-3 px-3.5 text-left text-[var(--daily-ink)] shadow-[0_8px_16px_rgba(0,0,0,0.35)] hover:border-[var(--daily-muted)]',
        FOCUS_RING,
      )}
    >
      <span aria-hidden className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center gap-1.5 text-xs leading-4 text-[var(--daily-muted)]">
          <StimmtsMark className="flex-none text-[9px]" />
          <span className="min-w-0 truncate">
            {shortFeedDate(card.playDate, locale)}
          </span>
        </span>
        <span className="truncate text-[15px] font-bold leading-5">
          {card.shortName}
        </span>
      </span>
      <span
        aria-hidden
        className="flex-none -rotate-6 whitespace-nowrap rounded-sm border-2 border-brand-red px-1.5 font-display text-sm font-extrabold leading-5 tabular-nums text-brand-red"
      >
        {card.score}/{MAX_SCORE}
      </span>
    </button>
  );
}

/**
 * The player's finished Stimmkarten: the newest open, the others as slim
 * strips stacked behind it. One is open at a time; tapping a strip opens it
 * where it stands and the open one folds into a strip.
 */
function CardDeck({ cards }: { cards: DeckCard[] }) {
  const t = useTranslations('stimmts.deck');
  // By number, not position: a game finished in another tab adds a card at
  // the front, which must not change which one is open.
  const [openNumber, setOpenNumber] = useState<number | null>(null);
  const found = cards.findIndex((card) => card.number === openNumber);
  const current = found === -1 ? 0 : found;
  const openLink = useRef<HTMLAnchorElement>(null);
  const focusOpen = useRef(false);

  // The strip that was tapped is gone once its card opens, which would drop
  // the keyboard's place; focus follows to the card that took its seat.
  useEffect(() => {
    if (focusOpen.current && openNumber !== null) {
      focusOpen.current = false;
      openLink.current?.focus();
    }
  }, [openNumber]);

  return (
    <section aria-labelledby="stimmts-deck" className="flex flex-col gap-3">
      <h1
        id="stimmts-deck"
        className="text-[15px] font-semibold text-[var(--daily-muted)]"
      >
        {t('heading')}
      </h1>
      {cards.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--daily-border)] px-4 py-6 text-center text-[15px] text-[var(--daily-muted)]">
          {t('empty')}
        </p>
      ) : (
        <ul
          // biome-ignore lint/a11y/noRedundantRoles: list-none drops the list role in Safari
          role="list"
          className="m-0 flex list-none flex-col p-0"
        >
          {cards.map((card, index) => {
            const beside = index === current || index - 1 === current;
            return (
              <li
                key={card.number}
                className="relative transition-[margin] duration-[220ms] ease-out motion-reduce:transition-none"
                style={{
                  zIndex: cards.length - index,
                  marginTop: index === 0 ? 0 : beside ? GAP : -OVERLAP,
                }}
              >
                {index === current ? (
                  <OpenCard card={card} linkRef={openLink} />
                ) : (
                  <Strip
                    card={card}
                    onOpen={() => {
                      focusOpen.current = true;
                      setOpenNumber(card.number);
                    }}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default CardDeck;
