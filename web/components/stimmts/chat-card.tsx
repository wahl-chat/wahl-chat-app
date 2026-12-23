'use client';

import ChatMarkdown from '@/components/chat/chat-markdown';
import ChatToolStatus from '@/components/chat/chat-tool-status';
import SourcesButton from '@/components/chat/sources-button';
import ThinkingMessage from '@/components/chat/thinking-message';
import { CARD_SURFACE, FOCUS_RING } from '@/components/daily/card-styles';
import { Link } from '@/i18n/navigation';
import {
  type ChatChip,
  chatChips,
  stimmtsChatHref,
} from '@/lib/stimmts/chat-chips';
import { type ChatTurn, remainingChips } from '@/lib/stimmts/chat-turns';
import type { Puzzle } from '@/lib/stimmts/types';
import type { StimmtsChat } from '@/lib/stimmts/use-chat';
import { cn } from '@/lib/utils';
import { ArrowRight, ArrowUp, ChevronDown } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';

type Props = {
  puzzle: Puzzle;
  /** The day's one conversation, shared with the other card that shows it. */
  chat: StimmtsChat;
};

/**
 * Follow-up questions about the day's vote, answered inside the card the way
 * the general chat answers them: its thinking lines, its Markdown and its
 * "Quellen" button. Only the latest answer stays open; older ones fold away
 * so the card does not push the result off the screen. "Im Chat weiter"
 * opens the full chat with the latest question only: no session or history
 * travels, so it starts fresh.
 */
function ChatCard({ puzzle, chat }: Props) {
  const t = useTranslations('stimmts.chat');
  const locale = useLocale();
  const headingId = useId();
  const inputId = useId();
  const latestQuestionRef = useRef<HTMLParagraphElement>(null);
  const focusQuestion = useRef(false);
  const [draft, setDraft] = useState('');

  const { turns, streaming } = chat;
  const chips = remainingChips(chatChips(locale), turns);
  const latest = turns.at(-1);
  const older = turns.slice(0, -1);

  useEffect(() => {
    if (!focusQuestion.current) return;
    focusQuestion.current = false;
    latestQuestionRef.current?.focus();
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (streaming || !draft.trim()) return;
    chat.ask(draft);
    setDraft('');
  };

  const askChip = (chip: ChatChip) => {
    if (streaming) return;
    // The chip disappears once asked, so focus goes to the question it
    // asked rather than falling back to the page. Not to the input: on a
    // phone that would open the keyboard over the answer.
    focusQuestion.current = true;
    chat.ask(chip.question, chip);
  };

  return (
    <section
      aria-labelledby={headingId}
      className={cn(CARD_SURFACE, 'flex flex-col gap-3 p-4')}
    >
      <h2 id={headingId} className="text-[15px] font-semibold">
        {t('heading')}
      </h2>

      {older.map((turn) => (
        <div key={turn.id} className="flex flex-col gap-3">
          <button
            type="button"
            aria-expanded={turn.open}
            onClick={() => chat.toggle(turn.id)}
            className={cn(
              'flex min-h-11 w-full items-center gap-2.5 rounded-[10px] border border-[var(--daily-border)] px-3 py-1.5 text-start',
              FOCUS_RING,
            )}
          >
            <span className="flex min-w-0 flex-1 flex-col gap-px">
              <span className="truncate text-sm font-medium">
                {turn.question}
              </span>
              <span className="text-xs text-[var(--daily-muted)]">
                {turn.open ? t('expanded') : t('collapsed')}
              </span>
            </span>
            <ChevronDown
              aria-hidden
              className={cn(
                'size-[18px] shrink-0 transition-transform motion-reduce:transition-none',
                turn.open && 'rotate-180',
              )}
            />
          </button>
          {turn.open && <Answer turn={turn} puzzle={puzzle} />}
        </div>
      ))}

      {latest && (
        <>
          <p
            ref={latestQuestionRef}
            tabIndex={-1}
            className="max-w-[85%] self-end rounded-[18px] bg-[var(--daily-surface)] px-3.5 py-[9px] text-[15px] leading-[21px] outline-none"
          >
            {latest.question}
          </p>
          {/* aria-busy holds the announcement until the answer is whole:
              read out word by word, it would be a stutter. */}
          <div
            aria-live="polite"
            aria-busy={latest.status === 'streaming'}
            className="flex flex-col gap-2"
          >
            <Answer turn={latest} puzzle={puzzle} />
          </div>
          {latest.status === 'done' && (
            <Link
              href={stimmtsChatHref(puzzle, latest.question, latest.preset)}
              className={cn(
                'inline-flex min-h-11 items-center gap-1.5 self-start rounded-sm text-sm font-semibold',
                FOCUS_RING,
              )}
            >
              {t('continue')}
              <ArrowRight
                aria-hidden
                strokeWidth={2.25}
                className="size-[15px]"
              />
            </Link>
          )}
        </>
      )}

      {chips.length > 0 && (
        <div
          role="group"
          aria-label={t('suggestions')}
          className="mt-0.5 flex flex-wrap gap-2"
        >
          {chips.map((chip) => (
            // aria-disabled rather than disabled while an answer streams: a
            // disabled button drops the focus it holds.
            <button
              key={chip.question}
              type="button"
              aria-disabled={streaming}
              onClick={() => askChip(chip)}
              className={cn(
                'inline-flex min-h-11 max-w-full items-center whitespace-normal rounded-[20px] bg-[var(--daily-surface)] px-4 py-2.5 text-start text-sm leading-5 aria-disabled:cursor-not-allowed aria-disabled:opacity-50',
                FOCUS_RING,
              )}
            >
              {chip.question}
            </button>
          ))}
        </div>
      )}

      {/* Sized so the placeholder fits a 375 px screen: below 420 px the
          mark gives up its 28 px to the field, and the send button keeps a
          44 px tap area around its 38 px circle without widening the row. */}
      <form
        onSubmit={submit}
        className="flex items-center gap-2 rounded-full border border-[var(--daily-border)] bg-[var(--daily-canvas)] py-[5px] pe-[5px] ps-3.5 focus-within:ring-2 focus-within:ring-[var(--daily-ink)]"
      >
        <ChatMark />
        <label htmlFor={inputId} className="sr-only">
          {t('inputLabel')}
        </label>
        {/* 16 px on phones: iOS zooms into any smaller field on focus. */}
        <input
          id={inputId}
          type="text"
          dir="auto"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={t('placeholder')}
          className="h-9 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-[var(--daily-muted)] md:text-[15px]"
        />
        <button
          type="submit"
          aria-label={t('send')}
          aria-disabled={streaming}
          className={cn(
            "relative inline-flex size-[38px] shrink-0 items-center justify-center rounded-full bg-[var(--daily-ink)] text-[var(--daily-canvas)] after:absolute after:-inset-[3px] after:content-[''] aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
            FOCUS_RING,
          )}
        >
          <ArrowUp aria-hidden strokeWidth={2.5} className="size-[17px]" />
        </button>
      </form>
    </section>
  );
}

function Answer({ turn, puzzle }: { turn: ChatTurn; puzzle: Puzzle }) {
  const t = useTranslations('stimmts.chat');
  // As in the general chat: what the agent looks up until the words come.
  const waiting = turn.status === 'streaming' && !turn.answer;
  return (
    <div className="flex flex-col gap-2">
      {waiting &&
        (turn.toolStatus.length > 0 ? (
          <ChatToolStatus lines={turn.toolStatus} />
        ) : (
          <ThinkingMessage />
        ))}
      {turn.answer && (
        <div className="text-[15px] leading-[23px] text-[var(--daily-body)]">
          <ChatMarkdown
            message={{ content: turn.answer, sources: turn.sources }}
          />
        </div>
      )}
      {turn.status === 'done' && turn.sources.length > 0 && (
        <div className="self-start">
          <SourcesButton sources={turn.sources} messageContent={turn.answer} />
        </div>
      )}
      {turn.status === 'error' && (
        <p className="text-[13px] text-[var(--daily-muted)]">
          {t('failed')}{' '}
          <Link
            href={stimmtsChatHref(puzzle, turn.question, turn.preset)}
            className={cn(
              'inline-flex min-h-11 items-center rounded-sm font-semibold text-[var(--daily-ink)] underline-offset-2 hover:underline',
              FOCUS_RING,
            )}
          >
            {t('askInChat')}
          </Link>
        </p>
      )}
    </div>
  );
}

/** The wahl.chat speech bubble with its red tick. */
function ChatMark() {
  return (
    <svg
      aria-hidden
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="hidden shrink-0 min-[420px]:block"
    >
      <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
      <path d="m8.5 12 2.5 2.5 4.5-5" stroke="#ed3833" />
    </svg>
  );
}

export default ChatCard;
