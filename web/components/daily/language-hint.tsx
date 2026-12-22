'use client';

import { useSwitchLocale } from '@/components/locale/use-switch-locale';
import { DEFAULT_LOCALE, LOCALE_INFO, type Locale } from '@/i18n/locales';
import { browserStorage, claimOnce, isClaimed } from '@/lib/browser-storage';
import { offeredLocale } from '@/lib/daily/language-hint';
import { ArrowRightIcon, XIcon } from 'lucide-react';
import { useLocale } from 'next-intl';
import { useEffect, useState } from 'react';
import { CARD_SURFACE, FOCUS_RING, MUTED_TEXT } from './card-styles';

// Named when English was the only offer; kept so a dismissal still holds.
const DISMISSED_KEY = 'feed:english-hint-dismissed';

/**
 * One line on the German feed, in the reader's own language, for a browser
 * that lists no German at all: the language switch sits in the menu, whose
 * label such a reader may not understand. Gone for good once dismissed or a
 * language is chosen; it never switches by itself.
 */
export function LanguageHint() {
  const locale = useLocale();
  const { switchTo, pending } = useSwitchLocale();
  const [offer, setOffer] = useState<Locale | null>(null);

  useEffect(() => {
    // `null`: storage is blocked, so a dismissal could never be remembered.
    const offered =
      locale === DEFAULT_LOCALE &&
      isClaimed(browserStorage(), DISMISSED_KEY) === false
        ? offeredLocale(navigator.languages, document.cookie)
        : null;
    setOffer(offered);
  }, [locale]);

  const text = offer ? LOCALE_INFO[offer].offer : null;
  if (!offer || !text) {
    return null;
  }
  return (
    <div
      lang={LOCALE_INFO[offer].lang}
      dir={LOCALE_INFO[offer].dir}
      className={`${CARD_SURFACE} flex min-h-11 items-center justify-between ps-4 pe-1 text-[14px]`}
    >
      <button
        type="button"
        disabled={pending}
        onClick={() => switchTo(offer)}
        className={`${FOCUS_RING} flex min-h-11 flex-1 items-center gap-1.5 rounded font-medium`}
      >
        {text}
        <ArrowRightIcon className="size-4" aria-hidden />
      </button>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => {
          claimOnce(browserStorage(), DISMISSED_KEY);
          setOffer(null);
        }}
        className={`${FOCUS_RING} ${MUTED_TEXT} flex size-11 items-center justify-center rounded-full`}
      >
        <XIcon className="size-4" aria-hidden />
      </button>
    </div>
  );
}
