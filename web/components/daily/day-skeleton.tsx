import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';
import { CARD_SURFACE, FOCUS_RING, MUTED_TEXT } from './card-styles';

const BLOCK = 'animate-pulse rounded bg-[var(--daily-surface)]';

function CardSkeleton({ media }: { media?: boolean }) {
  return (
    <div className={cn(CARD_SURFACE, 'flex flex-col overflow-hidden')}>
      {media && <div className={cn(BLOCK, 'aspect-video rounded-none')} />}
      <div className="flex flex-col gap-2 p-4">
        <div className={cn(BLOCK, 'h-3 w-1/3')} />
        <div className={cn(BLOCK, 'h-5 w-11/12')} />
        <div className={cn(BLOCK, 'h-5 w-2/3')} />
        <div className={cn(BLOCK, 'mt-1 h-3.5 w-full')} />
        <div className={cn(BLOCK, 'h-3.5 w-5/6')} />
      </div>
    </div>
  );
}

/** A sitting day's shape while older days load: the Hot Topic, then the
 * start of the day's swipe row, so the feed does not jump when it arrives. */
function DaySkeleton() {
  const t = useTranslations('feed');
  return (
    <div
      aria-busy="true"
      aria-label={t('loadingOlderDays')}
      className="flex w-full flex-col gap-8"
    >
      <div aria-hidden className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className={cn(BLOCK, 'h-5 w-28')} />
          <div className={cn(BLOCK, 'h-3 w-32')} />
        </div>
        <CardSkeleton media />
      </div>
      <div aria-hidden className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <div className={cn(BLOCK, 'h-3 w-40')} />
          <div className={cn(BLOCK, 'h-5 w-48')} />
        </div>
        <div className="-mx-4 flex gap-3 overflow-hidden px-4">
          <div className="w-[86%] shrink-0 md:w-[48%]">
            <CardSkeleton />
          </div>
          <div className="w-[86%] shrink-0 md:w-[48%]">
            <CardSkeleton />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Where an opened item's details go while they load: its key points and who
 * said what, sized like them so nothing jumps when they arrive. After a
 * failed read, a retry in their place.
 */
export function DetailSkeleton({
  failed,
  onRetry,
}: {
  failed: boolean;
  onRetry: () => void;
}) {
  const t = useTranslations('feed');
  if (failed) {
    return (
      <div className="flex flex-col items-start gap-3 px-4 pt-4" role="alert">
        <p className={cn('text-[15px]', MUTED_TEXT)}>{t('detailFailed')}</p>
        <button
          type="button"
          onClick={onRetry}
          className={cn(
            FOCUS_RING,
            'h-10 rounded-lg border border-[var(--daily-border)] px-4 text-[15px]',
            MUTED_TEXT,
          )}
        >
          {t('retry')}
        </button>
      </div>
    );
  }
  return (
    <div
      aria-busy="true"
      aria-label={t('loadingDetail')}
      className="flex flex-col gap-6 px-4 pt-4"
    >
      <div aria-hidden className="flex flex-col gap-2">
        <div className={cn(BLOCK, 'h-3.5 w-24')} />
        <div className={cn(BLOCK, 'h-4 w-full')} />
        <div className={cn(BLOCK, 'h-4 w-11/12')} />
        <div className={cn(BLOCK, 'h-4 w-4/5')} />
      </div>
      <div aria-hidden className="flex flex-col gap-3">
        <div className={cn(BLOCK, 'h-3.5 w-32')} />
        {[0, 1, 2].map((row) => (
          <div
            key={row}
            className={cn(CARD_SURFACE, 'flex flex-col gap-2 p-4')}
          >
            <div className={cn(BLOCK, 'h-4 w-1/4')} />
            <div className={cn(BLOCK, 'h-3.5 w-full')} />
            <div className={cn(BLOCK, 'h-3.5 w-3/4')} />
          </div>
        ))}
      </div>
    </div>
  );
}

export default DaySkeleton;
