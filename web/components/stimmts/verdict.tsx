import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';

/**
 * Right or wrong, as a filled glyph in the result colours, never the seat
 * colours: a red "Nein" seat must not read as a mistake.
 */
export function Verdict({
  correct,
  className,
}: {
  correct: boolean;
  className?: string;
}) {
  const t = useTranslations('stimmts.reveal');
  return (
    <span
      className={cn(
        'inline-flex size-6 flex-none items-center justify-center rounded-full text-[13px] font-bold leading-4 text-[var(--result-glyph,var(--daily-canvas))]',
        correct ? 'bg-result-correct' : 'bg-result-wrong',
        className,
      )}
    >
      <span aria-hidden>{correct ? '✓' : '✗'}</span>
      <span className="sr-only">{correct ? t('correct') : t('wrong')}</span>
    </span>
  );
}
