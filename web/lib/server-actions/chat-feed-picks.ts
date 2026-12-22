'use server';

import { DEFAULT_LOCALE, isLocale } from '@/i18n/locales';
import { type FeedPick, feedPicks } from '@/lib/chat-feed';
import { getParliamentFeedIn } from '@/lib/firebase/firebase-server';

/** The Bundestag feed's latest two weeks, as the general chat offers them in
 * `locale`. The client names the locale, so an unknown one reads German. */
export async function getChatFeedPicks(locale: string): Promise<FeedPick[]> {
  const known = isLocale(locale) ? locale : DEFAULT_LOCALE;
  const page = await getParliamentFeedIn('bundestag', known);
  return feedPicks(page.items, known);
}
