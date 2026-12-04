import type { Guesses, Puzzle } from '@/lib/stimmts/types';
import { useTranslations } from 'next-intl';
import PillButton from './pill-button';
import TipRow from './tip-row';

type Props = {
  puzzle: Puzzle;
  guesses: Guesses;
  onEdit: (partyId: string) => void;
  onReveal: () => void;
};

/**
 * Every party has a tip, and nothing is final yet: the last look at all five
 * before "Auflösen", the only step that ends the game.
 */
function ReviewStep({ puzzle, guesses, onEdit, onReveal }: Props) {
  const t = useTranslations('stimmts.review');
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-[var(--daily-border)] bg-[var(--daily-canvas)] p-4">
      {/* The page's own heading already says it to screen readers, and the
          focus lands there when the review opens. */}
      <p aria-hidden className="text-xl font-semibold">
        {t('title')}
      </p>
      <TipRow
        puzzle={puzzle}
        guesses={guesses}
        current={null}
        onEdit={onEdit}
      />
      <p className="text-sm text-[var(--daily-muted)]">{t('hint')}</p>
      <PillButton onClick={onReveal}>{t('reveal')}</PillButton>
    </div>
  );
}

export default ReviewStep;
