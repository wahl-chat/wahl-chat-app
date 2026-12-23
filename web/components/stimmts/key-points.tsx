import { FOCUS_RING, SECTION_LABEL } from '@/components/daily/card-styles';
import { LOCALE_INFO } from '@/i18n/locales';
import {
  keyPointSourceContext,
  keyPointSourceLabel,
  keyPointSourceUrl,
} from '@/lib/stimmts/drucksache';
import type { KeyPoint } from '@/lib/stimmts/types';
import { cn } from '@/lib/utils';
import { useLocale, useTranslations } from 'next-intl';

/**
 * "Kernpunkte": three plain sentences, each followed by the Drucksache page
 * that backs it, so every claim on the front of the card is one tap from its
 * source.
 */
function KeyPoints({
  points,
  lang,
}: {
  points: KeyPoint[];
  /** The language of the point texts, which may lag behind the page's. */
  lang: string;
}) {
  const t = useTranslations('stimmts.keyPoints');
  const locale = useLocale();
  return (
    <>
      <p className={cn(SECTION_LABEL, 'text-[13px]')}>{t('label')}</p>
      <ul
        lang={lang}
        className="flex list-disc flex-col gap-1 ps-[18px] text-[15px] leading-[21px] text-[var(--daily-body)] md:gap-2 md:text-base md:leading-6"
      >
        {points.map((point) => (
          <li key={point.text}>
            {point.text}{' '}
            <a
              href={keyPointSourceUrl(point.source)}
              target="_blank"
              rel="noopener noreferrer"
              // The invisible layer stretches the 20 px chip to a 24 px
              // target; more would overlap the chip in the next bullet.
              className={cn(
                FOCUS_RING,
                "relative inline-flex h-5 items-center whitespace-nowrap rounded-full bg-[var(--daily-surface)] px-2 align-[1px] text-xs font-medium leading-none text-[var(--daily-ink)] transition-colors before:absolute before:inset-x-0 before:-inset-y-0.5 before:content-[''] hover:bg-[var(--daily-border)]",
              )}
            >
              <span lang={LOCALE_INFO[locale].lang}>
                {keyPointSourceLabel(point.source, locale)}
                <span className="sr-only">
                  {keyPointSourceContext(point.source, locale)}
                </span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}

export default KeyPoints;
