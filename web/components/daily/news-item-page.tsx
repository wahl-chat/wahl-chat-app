'use client';

import AiDisclaimer from '@/components/legal/ai-disclaimer';
import { Link } from '@/i18n/navigation';
import { FEED_CHAT_ENABLED } from '@/lib/daily/chat-handoff';
import type { DetailItem } from '@/lib/daily/items';
import { feedDayHref, shareItem } from '@/lib/daily/share';
import type { GlossaryEntry } from '@/lib/firebase/firebase.types';
import { cn } from '@/lib/utils';
import { ChevronLeftIcon, ShareIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { FOCUS_RING, META_TEXT, MUTED_TEXT } from './card-styles';
import { FeedChatProvider } from './feed-chat';
import { GlossaryProvider } from './glossary-text';
import {
  AskPanel,
  ItemDetail,
  ItemOverlaySheets,
  useItemContext,
  useItemOverlays,
} from './item-detail';

const ICON_BUTTON = cn(
  FOCUS_RING,
  'flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-[var(--daily-surface)]',
);

/** The headline as the page's one h1. */
function PageTitle({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return <h1 className={className}>{children}</h1>;
}

/**
 * One item on its own page: what the feed's dialog shows, for a shared link,
 * a reload or a search result. The way back leads to the item's sitting day
 * in the feed.
 */
export function NewsItemPage({
  item,
  heat,
  glossary,
  opinionsEnabled,
}: {
  item: DetailItem;
  heat: number | undefined;
  glossary: GlossaryEntry[];
  opinionsEnabled: boolean;
}) {
  const t = useTranslations('feed');
  const overlays = useItemOverlays(item);
  const context = useItemContext(item);
  return (
    <GlossaryProvider entries={glossary}>
      <FeedChatProvider openItemId={item.key}>
        <article className="-mx-4 flex flex-col md:mx-0 md:mt-4 md:rounded-xl md:border md:border-[var(--daily-border)] md:dark:border-zinc-600">
          <header className="flex items-center justify-between gap-2 border-b border-[var(--daily-border)] px-2 py-1.5">
            <Link
              href={feedDayHref(item.digest.date, item.digest.region)}
              aria-label={t('backToFeed')}
              className={ICON_BUTTON}
            >
              <ChevronLeftIcon className="size-6" />
            </Link>
            <p className={cn('truncate text-[15px]', MUTED_TEXT)}>{context}</p>
            <button
              type="button"
              aria-label={t('share')}
              onClick={() => shareItem(item, t('linkCopied'))}
              className={ICON_BUTTON}
            >
              <ShareIcon className="size-5" />
            </button>
          </header>
          <AiDisclaimer
            variant="feed"
            className={cn(META_TEXT, 'my-0 px-4 py-2 text-start')}
          />
          <div className="pb-6">
            <ItemDetail
              item={item}
              heat={heat}
              Title={PageTitle}
              overlays={overlays}
              opinionsEnabled={opinionsEnabled}
            />
          </div>
          {FEED_CHAT_ENABLED && (
            <AskPanel
              item={item}
              className="sticky bottom-0 z-10 border-t border-[var(--daily-border)] bg-[var(--daily-canvas)] md:rounded-b-xl"
            />
          )}
          <ItemOverlaySheets overlays={overlays} />
        </article>
      </FeedChatProvider>
    </GlossaryProvider>
  );
}
