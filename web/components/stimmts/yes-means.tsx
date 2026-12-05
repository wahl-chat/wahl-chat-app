import { yesMeaning } from '@/lib/stimmts/labels';
import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';
import VoteDot from './vote-dot';

/** The "Ja" key that leads every "bedeutet: …" line. */
export function YesKey({ className }: { className?: string }) {
  const t = useTranslations('stimmts.answers');
  return (
    <span
      className={cn(
        'inline-flex h-[22px] flex-none items-center gap-1.5 rounded-full bg-[var(--daily-surface)] px-2 font-sans text-[13px] font-bold',
        className,
      )}
    >
      <VoteDot kind="yes" />
      {t('yes')}
    </span>
  );
}

/** What "Ja" means for this vote, as one slim line. */
function YesMeans({ yesMeans }: { yesMeans: string }) {
  const t = useTranslations('stimmts.yesMeans');
  return (
    <p className="flex items-start gap-3 rounded-md border border-[var(--daily-border)] p-3 text-[15px] leading-[22px]">
      <YesKey />
      <span>{t('means', { meaning: yesMeaning(yesMeans) })}</span>
    </p>
  );
}

export default YesMeans;
