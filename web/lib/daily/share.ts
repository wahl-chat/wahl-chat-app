import type { DailyDigest } from '@/lib/firebase/firebase.types';
import { toast } from 'sonner';
import { type DetailItem, itemTitle } from './items';
import { STATE_PARAM } from './region';

const ITEM_PARAM = 'item';
export const DAY_PARAM = 'tag';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** `DE` for the Bundestag, `ST` for `DE-ST`: the item's code in a selection. */
function stateCode(region: string): string {
  return region.replace(/^DE-/, '');
}

/**
 * The current view with `item` pointing at this card. An item resolves only
 * within the selected parliaments, and a selection restored from storage is
 * not in the URL, so the link always names the item's own parliament too.
 */
export function itemShareUrl(
  href: string,
  key: string,
  region: string,
): string {
  const url = new URL(href);
  url.searchParams.set(ITEM_PARAM, key);
  // An item link opens the item; a day it was opened from is not part of it.
  url.searchParams.delete(DAY_PARAM);
  withParliament(url, region);
  return url.toString();
}

/** The current view scrolled to one sitting day, like `itemShareUrl`. */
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

/** The feed opened on this item, as a site-relative link. */
export function feedItemHref(key: string, region: string): string {
  const url = new URL(itemShareUrl('https://wahl.chat/', key, region));
  return `${url.pathname}${url.search}`;
}

export function shareItem(
  item: DetailItem,
  copiedMessage: string,
): Promise<void> {
  const url = itemShareUrl(window.location.href, item.key, item.digest.region);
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
