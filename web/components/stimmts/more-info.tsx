import { FOCUS_RING, META_TEXT } from '@/components/daily/card-styles';
import { TranslationNotice } from '@/components/locale/translation-notice';
import { DEFAULT_LOCALE } from '@/i18n/locales';
import { feedDate, formatDate } from '@/lib/stimmts/labels';
import { puzzleProseLang, puzzleProseLocale } from '@/lib/stimmts/translation';
import type { BillDocument, Puzzle } from '@/lib/stimmts/types';
import { cn } from '@/lib/utils';
import { ArrowLeft, ArrowUpRight, ChevronUp } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { Ref } from 'react';

const BACK_BUTTON = cn(
  FOCUS_RING,
  'inline-flex min-h-11 items-center gap-1.5 self-start rounded-sm',
);

const DOC_LINK = cn(
  FOCUS_RING,
  'inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[var(--daily-surface)] px-3.5 text-sm text-[var(--daily-ink)] transition-colors hover:bg-[var(--daily-border)]',
);

const DD = 'mt-0.5 text-[15px] leading-[22px] text-[var(--daily-body)]';

type Props = {
  id: string;
  puzzle: Puzzle;
  /** The front shows the briefing paragraph (a puzzle without key points). */
  briefingOnFront: boolean;
  /** Hidden while the card shows its front; kept in the DOM for aria-controls. */
  hidden: boolean;
  headingRef: Ref<HTMLHeadingElement>;
  onClose: () => void;
};

type MoreInfoT = ReturnType<typeof useTranslations<'stimmts.moreInfo'>>;

/**
 * "Gesetzentwurf der Bundesregierung, 21. Wahlperiode". The type and the
 * submitter are the Drucksache's own German words.
 */
function documentKind(document: BillDocument, t: MoreInfoT): string {
  const submitter =
    'initiator' in document
      ? document.initiator
      : t('submitterFraktion', { fraktion: document.fraktion });
  const period = Number(document.number.split('/')[0]);
  return t('documentKind', { type: document.type, submitter, period });
}

/**
 * The rest of the briefing: the full summary and the document the vote was
 * on. Below md it opens under the key points; from md up it is the back of
 * the card, so the way back sits on top there and at the end on a phone,
 * where the player has just scrolled through it.
 */
function MoreInfo({
  id,
  puzzle,
  briefingOnFront,
  hidden,
  headingRef,
  onClose,
}: Props) {
  const t = useTranslations('stimmts.moreInfo');
  const locale = useLocale();
  const { document } = puzzle;
  return (
    <div
      id={id}
      hidden={hidden}
      // A display class would beat the bare `hidden` attribute.
      className={cn(
        hidden ? 'hidden' : 'flex',
        'scroll-mt-[calc(var(--header-height)+16px)] flex-col gap-4 pb-2.5 pt-0.5 animate-in fade-in duration-200 md:pt-0',
      )}
    >
      <button
        type="button"
        onClick={onClose}
        className={cn(
          BACK_BUTTON,
          '-mb-1.5 -mt-2.5 hidden text-sm font-medium text-[var(--daily-muted)] md:inline-flex',
        )}
      >
        <ArrowLeft aria-hidden strokeWidth={2.25} className="size-4" />
        {t('back')}
      </button>
      {/* Where focus lands on opening, so a screen reader starts here. */}
      <h3
        ref={headingRef}
        tabIndex={-1}
        className={cn(META_TEXT, 'font-normal outline-none')}
      >
        {document
          ? t('documentHeading', {
              number: document.number,
              date: formatDate(document.date, locale),
            })
          : t('voteHeading', { date: formatDate(puzzle.voteDate, locale) })}
      </h3>
      {/* Below md the front stays open above, so a front that already shows
          the briefing must not show it twice; from md up the front is gone. */}
      <p
        lang={puzzleProseLang(puzzle)}
        className={cn(
          'hyphens-auto text-[15px] leading-[22px] text-[var(--daily-body)]',
          briefingOnFront && 'hidden md:block',
        )}
      >
        {puzzle.briefing}
      </p>
      {puzzleProseLocale(puzzle) !== DEFAULT_LOCALE && (
        <TranslationNotice kind="content" />
      )}
      {document ? (
        <section className="flex flex-col gap-2.5 border-t border-[var(--daily-border)] pt-3.5">
          <h3 className="text-sm font-semibold text-[var(--daily-muted)]">
            {t('document')}
          </h3>
          <dl className="flex flex-col gap-2.5 [overflow-wrap:anywhere]">
            <div>
              <dt className={META_TEXT}>{t('kind')}</dt>
              <dd className={DD}>{documentKind(document, t)}</dd>
            </div>
            <div>
              <dt className={META_TEXT}>{t('officialTitle')}</dt>
              <dd lang="de" className={cn(DD, 'hyphens-auto')}>
                {document.title}
              </dd>
            </div>
            <div>
              <dt className={META_TEXT}>{t('voted')}</dt>
              <dd className={DD}>
                {document.votedIn
                  ? t('votedOnIn', {
                      date: feedDate(puzzle.voteDate, locale),
                      label: document.votedIn.label,
                    })
                  : t('votedOn', { date: feedDate(puzzle.voteDate, locale) })}
              </dd>
            </div>
          </dl>
          <div className="flex flex-wrap gap-2">
            <a
              href={document.url}
              target="_blank"
              rel="noopener noreferrer"
              className={DOC_LINK}
            >
              {t('pdf', { number: document.number })}
              <ArrowUpRight aria-hidden strokeWidth={2} className="size-3.5" />
            </a>
            {document.votedIn && (
              <a
                href={document.votedIn.url}
                target="_blank"
                rel="noopener noreferrer"
                className={DOC_LINK}
              >
                {t('votedInPdf', { number: document.votedIn.number })}
                <ArrowUpRight
                  aria-hidden
                  strokeWidth={2}
                  className="size-3.5"
                />
              </a>
            )}
          </div>
        </section>
      ) : (
        // Without a verified Drucksache, the vote's record is the source.
        <div className="flex flex-wrap gap-2 border-t border-[var(--daily-border)] pt-3.5">
          <a
            href={puzzle.source.url}
            target="_blank"
            rel="noopener noreferrer"
            className={DOC_LINK}
          >
            {puzzle.source.label}
            <ArrowUpRight aria-hidden strokeWidth={2} className="size-3.5" />
          </a>
        </div>
      )}
      <p className={META_TEXT}>{t('summaryBy')}</p>
      <button
        type="button"
        onClick={onClose}
        className={cn(
          BACK_BUTTON,
          'text-[15px] font-semibold text-[var(--daily-ink)] md:hidden',
        )}
      >
        <ChevronUp aria-hidden strokeWidth={2.25} className="size-4" />
        {t('back')}
      </button>
    </div>
  );
}

export default MoreInfo;
