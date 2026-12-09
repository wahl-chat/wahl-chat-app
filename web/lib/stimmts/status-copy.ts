import type { Locale } from '@/i18n/locales';
import { stimmtsT } from './i18n';
import { fullDate } from './labels';

/** What the status screens say before the launch and after the last quiz. */
export function runOverText(count: number, locale: Locale): string {
  return stimmtsT(locale)('status.runOverText', { count });
}

export function beforeLaunchText(startsOn: string, locale: Locale): string {
  return stimmtsT(locale)('status.beforeLaunchText', {
    date: fullDate(startsOn, locale),
  });
}
