'use client';

import { useSwitchLocale } from '@/components/locale/use-switch-locale';
import { DEFAULT_LOCALE } from '@/i18n/locales';
import { browserStorage, claimOnce, isClaimed } from '@/lib/browser-storage';
import { offersEnglish } from '@/lib/daily/english-hint';
import { ArrowRightIcon, XIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { CARD_SURFACE, FOCUS_RING, MUTED_TEXT } from './card-styles';

const DISMISSED_KEY = 'feed:english-hint-dismissed';

/**
 * One line in English on the German feed, for a browser that lists no German
 * at all: the language switch sits in the menu, whose label such a reader may
 * not understand. Gone for good once dismissed or a language is chosen; it
 * never switches by itself.
 */
export function EnglishHint() {
  const locale = useLocale();
  const t = useTranslations('locale');
  const { switchTo, pending } = useSwitchLocale();
  const [show, setShow] = useState(false);

  useEffect(() => {
    // `null`: storage is blocked, so a dismissal could never be remembered.
    setShow(
      locale === DEFAULT_LOCALE &&
        offersEnglish(navigator.languages, document.cookie) &&
        isClaimed(browserStorage(), DISMISSED_KEY) === false,
    );
  }, [locale]);

  if (!show) {
    return null;
  }
  return (
    <div
      lang="en"
      className={`${CARD_SURFACE} flex min-h-11 items-center justify-between pl-4 pr-1 text-[14px]`}
    >
      <button
        type="button"
        disabled={pending}
        onClick={() => switchTo('en')}
        className={`${FOCUS_RING} flex min-h-11 flex-1 items-center gap-1.5 rounded font-medium`}
      >
        {t('readEnglish')}
        <ArrowRightIcon className="size-4" aria-hidden />
      </button>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => {
          claimOnce(browserStorage(), DISMISSED_KEY);
          setShow(false);
        }}
        className={`${FOCUS_RING} ${MUTED_TEXT} flex size-11 items-center justify-center rounded-full`}
      >
        <XIcon className="size-4" aria-hidden />
      </button>
    </div>
  );
}
