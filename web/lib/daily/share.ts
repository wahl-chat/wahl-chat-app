import { splitLocalePrefix } from '@/i18n/locale-path';
import type { DailyDigest } from '@/lib/firebase/firebase.types';
import { toast } from 'sonner';
import { type DetailItem, itemTitle } from './items';
import { newsItemPath } from './news-path';
import { STATE_PARAM } from './region';

const ITEM_PARAM = 'item';
export const DAY_PARAM = 'tag';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** `DE` for the Bundestag, `ST` for `DE-ST`: the item's code in a selection. */
function stateCode(region: string): string {
  return region.replace(/^DE-/, '');
}

/** The item's page in the language of `href`, with nothing of the current
 * view: the page shows the item whatever was selected. */
export function itemShareUrl(href: string, key: string): string {
  const url = new URL(href);
  return `${url.origin}${splitLocalePrefix(url.pathname).prefix}${newsItemPath(key)}`;
}

/**
 * The feed scrolled to one sitting day, keeping the view's filters. The link
 * always names the day's own parliament: a day shows only within the
 * selected parliaments, and a selection restored from storage is not in the
 * URL.
 */
export function dayShareUrl(
  href: string,
  date: string,
  region: string,
): string {
  const url = new URL(href);
  url.searchParams.set(DAY_PARAM, date);
  url.searchParams.delete(ITEM_PARAM);
  withParliament(url, region);
  return url.toString();
}

/** The feed scrolled to one sitting day, as a site-relative link without a
 * language: the next-intl `Link` adds it. */
export function feedDayHref(date: string, region: string): string {
  const url = new URL(dayShareUrl('https://wahl.chat/', date, region));
  return `${url.pathname}${url.search}`;
}

function withParliament(url: URL, region: string) {
  const code = stateCode(region).toLowerCase();
  const states = (url.searchParams.get(STATE_PARAM) ?? '')
    .split(',')
    .filter(Boolean);
  if (!states.includes(code)) {
    url.searchParams.set(STATE_PARAM, [...states, code].join(','));
  }
}

/** A `tag` param, if it is a day at all. */
export function parseDayParam(value: unknown): string | undefined {
  return typeof value === 'string' && ISO_DAY.test(value) ? value : undefined;
}

/**
 * The day a shared link lands on: the day itself, or, if the feed has nothing
 * for it (yet, or any more), the closest day before it, else the oldest one.
 * `editionDates` is newest first.
 */
export function landingDay(
  date: string,
  editionDates: readonly string[],
): string | undefined {
  return editionDates.find((d) => d <= date) ?? editionDates.at(-1);
}

export function shareItem(
  item: DetailItem,
  copiedMessage: string,
): Promise<void> {
  const url = itemShareUrl(window.location.href, item.key);
  return shareLink(itemTitle(item), url, copiedMessage);
}

export function shareDay(
  digest: DailyDigest,
  title: string,
  copiedMessage: string,
): Promise<void> {
  const url = dayShareUrl(window.location.href, digest.date, digest.region);
  return shareLink(title, url, copiedMessage);
}

async function shareLink(
  title: string,
  url: string,
  copiedMessage: string,
): Promise<void> {
  try {
    if (navigator.share) {
      await navigator.share({ title, url });
      return;
    }
    await navigator.clipboard.writeText(url);
    toast.success(copiedMessage);
  } catch {
    // The share sheet was dismissed.
  }
}
