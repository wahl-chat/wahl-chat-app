'use server';

import { DEFAULT_LOCALE, isLocale } from '@/i18n/locales';
import { type FeedPick, feedPicks } from '@/lib/chat-feed';
import { getParliamentFeed } from '@/lib/firebase/firebase-server';

/** The Bundestag feed's latest two weeks, as the general chat offers them in
 * `locale`. The client names the locale, so an unknown one reads German. */
export async function getChatFeedPicks(locale: string): Promise<FeedPick[]> {
  const page = await getParliamentFeed('bundestag');
  return feedPicks(page.items, isLocale(locale) ? locale : DEFAULT_LOCALE);
}
