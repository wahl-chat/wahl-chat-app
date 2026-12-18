'use client';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { LOCALES, LOCALE_INFO } from '@/i18n/locales';
import { cn } from '@/lib/utils';
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  LanguagesIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useSwitchLocale } from './use-switch-locale';

/**
 * "文A ▾": switches the page to another language at the same path, keeping
 * the query, and remembers the choice for prefix-less links. The menu names
 * each language in itself, not by a flag: Arabic is no one country's, and
 * Einfache Sprache no country's at all.
 */
export function LocaleSwitcher({
  className,
  align = 'end',
  chevron = 'trailing',
}: {
  /** Trigger styling, so it can sit in each header's own look. */
  className?: string;
  align?: 'start' | 'center' | 'end';
  /**
   * `leading` puts an arrow before the icon that turns down while the menu
   * is open, for a trigger without a border to mark it as a control. Off
   * where the trigger sits among icon buttons, like the menu's.
   */
  chevron?: 'trailing' | 'leading' | false;
}) {
  const locale = useLocale();
  const t = useTranslations('locale');
  const { switchTo: choose, pending } = useSwitchLocale();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t('current', { language: LOCALE_INFO[locale].endonym })}
        disabled={pending}
        className={cn(
          'group flex h-10 items-center gap-2 rounded-lg border border-border px-3 text-[15px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60',
          className,
        )}
      >
        {chevron === 'leading' && (
          <ChevronRightIcon
            className="size-4 transition-transform duration-200 group-data-[state=open]:rotate-90 motion-reduce:transition-none"
            aria-hidden
          />
        )}
        <LanguagesIcon className="size-5" aria-hidden />
        {/* On phones the header is tight; the bordered icon reads as a
            control without it. */}
        {chevron === 'trailing' && (
          <ChevronDownIcon className="hidden size-3.5 sm:block" aria-hidden />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="min-w-40">
        {LOCALES.map((option) => (
          <DropdownMenuItem
            key={option}
            onSelect={() => choose(option)}
            className="flex items-center gap-2.5"
          >
            <span lang={LOCALE_INFO[option].lang} className="flex-1">
              {LOCALE_INFO[option].endonym}
            </span>
            {option === locale && <CheckIcon className="size-4" aria-hidden />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
