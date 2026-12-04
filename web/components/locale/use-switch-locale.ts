'use client';

import type { Locale } from '@/i18n/locales';
import { usePathname, useRouter } from '@/i18n/navigation';
import { useLocale } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useTransition } from 'react';
import { rememberedLocaleCookie } from './remembered-locale';

/**
 * Switches the page to another language at the same path, keeping the query,
 * and remembers the choice. Every way to another language goes through here:
 * a plain link to a prefix-less German page would be sent straight back to
 * the remembered language by the middleware.
 */
export function useSwitchLocale(): {
  switchTo: (next: Locale) => void;
  pending: boolean;
} {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  const switchTo = (next: Locale) => {
    if (next === locale) {
      return;
    }
    document.cookie = rememberedLocaleCookie(next);
    const query = searchParams.toString();
    startTransition(() => {
      router.replace(query ? `${pathname}?${query}` : pathname, {
        locale: next,
      });
    });
  };

  return { switchTo, pending };
}
