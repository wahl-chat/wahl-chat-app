import { FOCUS_RING } from '@/components/daily/card-styles';
import { Button } from '@/components/ui/button';
import { askedIndex } from '@/lib/stimmts/game-view';
import { seatCount } from '@/lib/stimmts/hemicycle';
import { ANSWER_ORDER, partyLabel, yesMeaning } from '@/lib/stimmts/labels';
import type { Guesses, Puzzle, VoteAnswer } from '@/lib/stimmts/types';
import { useProgress } from '@/lib/stimmts/use-progress';
import { cn } from '@/lib/utils';
import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import BriefingCard from './briefing-card';
import PartyTile from './party-tile';
import { OUTLINE_BUTTON } from './pill-button';
import TipRow from './tip-row';
import VoteDot from './vote-dot';

// The answer buttons stay in the same place from one party to the next, so a
// quick double tap would answer two parties at once. They wait a moment after
// each new party appears, an edited one included. They are only marked unavailable, not disabled: a
// disabled button drops the keyboard focus, sending it back to the page top.
const TAP_GUARD_MS = 350;

type Props = {
  puzzle: Puzzle;
  guesses: Guesses;
  today: string;
  /** A party already answered, asked again to change its tip. */
  editing?: string;
  /** A tap on an answered party in the row above the card. */
  onEdit: (partyId: string) => void;
  /** After every answer, so the page can end an edit. */
  onAnswered?: () => void;
};

/**
 * The card for the party being asked: the first one without a tip, or the
 * one being edited. While answering, this card and the chamber above it are
 * all there is on screen; what "Ja" means rides along at the bottom, since
 * every answer depends on it. Under it, "Worum geht's?" holds the start
 * screen's briefing, open, so a player who hurried past it can read it next
 * to the answers. Closed, it stays closed from one party to the next.
 */
function GuessStep({
  puzzle,
  guesses,
  today,
  editing,
  onEdit,
  onAnswered,
}: Props) {
  const t = useTranslations('stimmts');
  const saveAnswer = useProgress((state) => state.answer);
  const index = askedIndex(puzzle, guesses, editing);
  const next = index >= 0 ? puzzle.parties[index] : undefined;
  const nextId = next?.partyId;
  const selected = editing && nextId ? guesses[nextId] : undefined;

  const answer = useCallback(
    (partyId: string, option: VoteAnswer) => {
      saveAnswer(puzzle, partyId, option, today);
      onAnswered?.();
    },
    [saveAnswer, puzzle, today, onAnswered],
  );

  // An edit is started from the row above, whose button may then no longer
  // be one (or be elsewhere), so the focus moves to the party now asked.
  const partyHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (editing) {
      partyHeading.current?.focus({ preventScroll: true });
    }
  }, [editing]);

  const [aboutOpen, setAboutOpen] = useState(true);
  const aboutId = useId();

  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(false);
    const timer = setTimeout(() => setReady(true), TAP_GUARD_MS);
    return () => clearTimeout(timer);
  }, [nextId]);

  // Keys 1 to 3 answer on a keyboard; no hint is shown for them.
  useEffect(() => {
    if (!nextId || !ready) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        // A held key repeats, and would answer every party in turn.
        event.repeat ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        target?.closest('input, textarea, [contenteditable="true"]')
      ) {
        return;
      }
      const option = ANSWER_ORDER[Number(event.key) - 1];
      if (option) {
        answer(nextId, option);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [answer, nextId, ready]);

  // No party left means every party has a tip; the page then shows the review.
  if (!next) {
    return null;
  }

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-[var(--daily-border)] bg-[var(--daily-canvas)] p-4">
      <TipRow
        puzzle={puzzle}
        guesses={guesses}
        current={next.partyId}
        onEdit={onEdit}
      />
      <p aria-live="polite" className="sr-only">
        {t('guess.announce', {
          current: index + 1,
          total: puzzle.parties.length,
          party: partyLabel(next.partyId),
        })}
      </p>
      <div className="flex items-center gap-3">
        <PartyTile partyId={next.partyId} />
        <div>
          <p className="text-sm text-[var(--daily-muted)]">
            {t('guess.progress', {
              current: index + 1,
              total: puzzle.parties.length,
              seats: seatCount(next),
            })}
          </p>
          <h2
            ref={partyHeading}
            tabIndex={-1}
            className="text-xl font-semibold focus:outline-none"
          >
            {partyLabel(next.partyId)}
          </h2>
        </div>
      </div>
      <p className="text-lg font-semibold">{t('guess.question')}</p>
      <div className="grid gap-2">
        {ANSWER_ORDER.map((option) => (
          <Button
            key={option}
            variant="outline"
            size="lg"
            aria-disabled={!ready}
            // Only an edit has a tip to show; a fresh party has none chosen.
            aria-pressed={selected ? option === selected : undefined}
            onClick={() => {
              if (ready) {
                answer(next.partyId, option);
              }
            }}
            className={cn(
              OUTLINE_BUTTON,
              'justify-start px-4 text-base aria-disabled:cursor-default aria-disabled:opacity-50 aria-pressed:border-2 aria-pressed:border-[var(--daily-ink)] aria-pressed:bg-[var(--daily-surface)]',
            )}
          >
            <VoteDot kind={option} />
            {t(`answers.${option}`)}
          </Button>
        ))}
      </div>
      <p className="flex items-baseline gap-2 text-[13px] leading-[18px] text-[var(--daily-muted)]">
        <VoteDot kind="yes" className="size-2 -translate-y-px" />
        <span>
          {t('yesMeans.full', { meaning: yesMeaning(puzzle.yesMeans) })}
        </span>
      </p>
      <div className="flex flex-col gap-1 border-t border-[var(--daily-border)] pt-1">
        <button
          type="button"
          aria-expanded={aboutOpen}
          aria-controls={aboutId}
          onClick={() => setAboutOpen(!aboutOpen)}
          className={cn(
            FOCUS_RING,
            'flex min-h-11 items-center justify-between gap-2 rounded-sm text-start text-[15px] font-semibold text-[var(--daily-ink)]',
          )}
        >
          {t('guess.about')}
          <ChevronDown
            aria-hidden
            strokeWidth={2.25}
            className={cn(
              'size-4 transition-transform motion-reduce:transition-none',
              aboutOpen && 'rotate-180',
            )}
          />
        </button>
        {/* Kept mounted while closed, so "Mehr Info" stays as the player
            left it. */}
        <div id={aboutId} hidden={!aboutOpen}>
          <BriefingCard puzzle={puzzle} inline />
        </div>
      </div>
    </section>
  );
}

export default GuessStep;
