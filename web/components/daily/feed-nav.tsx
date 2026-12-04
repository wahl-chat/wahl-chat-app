'use client';

import { Link } from '@/i18n/navigation';
import { isPlainClick } from '@/lib/daily/feed-trail';
import { newsItemPath } from '@/lib/daily/news-path';
import { type ComponentProps, createContext, useContext } from 'react';

/** Opens another feed item over the open one, so back returns to it. False
 * when the item is not loaded and the link has to load the page. */
export const OpenFeedItemContext = createContext<
  ((key: string) => boolean) | null
>(null);

export function useOpenFeedItem() {
  return useContext(OpenFeedItemContext);
}

/**
 * A link to an item's own page. A plain click in the feed opens the item
 * over it instead, and the address still becomes the page's; anywhere else,
 * or with a modifier key, it is an ordinary link. Crawlers follow the href.
 */
export function FeedItemLink({
  itemKey,
  onOpen,
  ...props
}: Omit<ComponentProps<typeof Link>, 'href' | 'onClick'> & {
  itemKey: string;
  /** Opens the item in place; false when it cannot, and the link loads. */
  onOpen: (() => boolean) | undefined;
}) {
  return (
    <Link
      {...props}
      href={newsItemPath(itemKey)}
      // One per card: prefetching them all would render every item's page.
      prefetch={false}
      onClick={(event) => {
        if (onOpen && isPlainClick(event) && onOpen()) {
          event.preventDefault();
        }
      }}
    />
  );
}
