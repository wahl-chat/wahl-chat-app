'use client';

import { LOCALES, LOCALE_INFO } from '@/i18n/locales';
import { cn } from '@/lib/utils';
import { LanguagesIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useSwitchLocale } from './use-switch-locale';

/**
 * Every language by its own name, for the menu and the footer. No flags: they
 * stand for countries, and each name is one its readers recognise. The icon
 * marks the row for someone who cannot read the page's language.
 */
export function LanguageChoice({ className }: { className?: string }) {
  const locale = useLocale();
  const t = useTranslations('locale');
  const { switchTo, pending } = useSwitchLocale();
  return (
    <div
      role="group"
      aria-label={t('label')}
      className={cn(
        'flex flex-wrap items-center gap-1 text-sm text-muted-foreground',
        className,
      )}
    >
      <LanguagesIcon className="me-1 size-4 shrink-0" aria-hidden />
      {LOCALES.map((option) => (
        <button
          key={option}
          type="button"
          lang={LOCALE_INFO[option].lang}
          aria-pressed={option === locale}
          disabled={pending}
          onClick={() => switchTo(option)}
          className={cn(
            'rounded-md px-2.5 py-2 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60',
            option === locale && 'bg-muted font-medium text-foreground',
          )}
        >
          {LOCALE_INFO[option].endonym}
        </button>
      ))}
    </div>
  );
}
