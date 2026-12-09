'use client';

import { LOCALE_INFO } from '@/i18n/locales';
import type { FeedPick } from '@/lib/chat-feed';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useMemo } from 'react';

/** "Abstimmung · 13. Nov. · angenommen", in the reader's language. */
export function usePickMeta(): (pick: FeedPick) => string {
  const t = useTranslations('generalChat');
  const locale = useLocale();
  const shortDay = useMemo(
    () =>
      new Intl.DateTimeFormat(LOCALE_INFO[locale].intl, {
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
      }),
    [locale],
  );
  return useCallback(
    (pick: FeedPick) =>
      [
        t(`kind.${pick.kind}`),
        shortDay.format(new Date(`${pick.date}T00:00:00Z`)),
        pick.outcome && t(`outcome.${pick.outcome}`),
      ]
        .filter(Boolean)
        .join(' · '),
    [t, shortDay],
  );
}
