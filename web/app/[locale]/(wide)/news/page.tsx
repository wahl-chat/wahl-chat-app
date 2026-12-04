import { redirectLocalized } from '@/i18n/server-navigation';

/**
 * `/news` above the item pages, for readers who shorten an item's address:
 * the feed. Temporary, so browsers do not cache it and `/news` can become a
 * page of its own (an archive of every item) later.
 */
async function NewsRedirect() {
  return redirectLocalized('/');
}

export default NewsRedirect;
