import { localizedUrl } from '@/lib/seo';
import { trackResultShared } from '@/lib/stimmts/analytics';
import { periodSeats } from '@/lib/stimmts/logo';
import {
  type DayRecord,
  PERIOD_LENGTH,
  summarizePeriod,
} from '@/lib/stimmts/period';
import { buildClosingShareText } from '@/lib/stimmts/share';
import { runOverText } from '@/lib/stimmts/status-copy';
import { useLocale, useTranslations } from 'next-intl';
import PeriodChamber from './period-chamber';
import ShareButton from './share-button';
import StatusScreen from './status-screen';

type Props = {
  /** Every day of the run, played or missed (see dayRecords). */
  days: DayRecord[];
  onOpenDay: (number: number) => void;
};

/**
 * After the last puzzle. It reports what the player did in numbers and never
 * says "you played them all", since most players will have missed days. A
 * player who never played gets the message alone.
 */
function ClosingScreen({ days, onOpenDay }: Props) {
  const t = useTranslations('stimmts');
  const locale = useLocale();
  const last = days.length;
  // The run's last Wahlperiode, with every day of it settled.
  const periodDays = days.slice(-(((last - 1) % PERIOD_LENGTH) + 1));
  const complete =
    periodDays.length === PERIOD_LENGTH &&
    periodDays.every((day) => day.kind === 'played');
  const summary = summarizePeriod(days);

  return (
    <StatusScreen
      title={t('status.runOverTitle')}
      text={runOverText(last, locale)}
    >
      {summary.played > 0 && (
        <div className="flex w-full flex-col items-center gap-8">
          <div className="flex w-full flex-col items-center gap-3">
            <PeriodChamber
              seats={periodSeats(periodDays, false)}
              complete={complete}
              // One past the last day: no seat is "today", every seat opens.
              today={last + 1}
              onOpen={onOpenDay}
              className="mx-auto max-w-[300px]"
            />
            <p className="text-sm text-[var(--daily-muted)]">
              {t.rich('closing.summary', {
                played: summary.played,
                days: last,
                correct: summary.correct,
                possible: summary.possible,
                num: (chunks) => (
                  <span className="font-display text-2xl font-extrabold tabular-nums text-[var(--daily-ink)]">
                    {chunks}
                  </span>
                ),
              })}
            </p>
          </div>
          <ShareButton
            text={buildClosingShareText({
              summary,
              days: last,
              url: localizedUrl('/stimmts', locale),
              locale,
            })}
            onShared={(method) => trackResultShared('closing', method)}
          />
        </div>
      )}
    </StatusScreen>
  );
}

export default ClosingScreen;
