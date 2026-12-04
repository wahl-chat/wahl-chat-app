'use client';

import LoadingSpinner from '@/components/loading-spinner';
import { useChatStore } from '@/components/providers/chat-store-provider';
import { Input } from '@/components/ui/input';
import { LOCALE_INFO } from '@/i18n/locales';
import { type FeedPick, filterPicks } from '@/lib/chat-feed';
import { getChatFeedPicks } from '@/lib/server-actions/chat-feed-picks';
import { cn } from '@/lib/utils';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState } from 'react';
import FeedPickThumb from './feed-pick-thumb';
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from './responsive-drawer-dialog';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** "Abstimmung · 10. Juli · angenommen", in the reader's language. */
export function usePickMeta(): (pick: FeedPick) => string {
  const t = useTranslations('generalChat');
  const locale = useLocale();
  const shortDay = useMemo(
    () =>
      new Intl.DateTimeFormat(LOCALE_INFO[locale].intl, {
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
      }),
    [locale],
  );
  return useCallback(
    (pick: FeedPick) =>
      [
        t(`kind.${pick.kind}`),
        shortDay.format(new Date(`${pick.date}T00:00:00Z`)),
        pick.outcome && t(`outcome.${pick.outcome}`),
      ]
        .filter(Boolean)
        .join(' · '),
    [t, shortDay],
  );
}

/** Picks the feed item the general chat is about; replaces its anchor. */
function ChatFeedPicker({ open, onOpenChange }: Props) {
  const t = useTranslations('generalChat.feedPicker');
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="md:max-w-lg">
        <ResponsiveDialogHeader className="text-left">
          <ResponsiveDialogTitle>{t('title')}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            {t('description')}
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {open && <FeedPickList onPicked={() => onOpenChange(false)} />}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

function FeedPickList({ onPicked }: { onPicked: () => void }) {
  const t = useTranslations('generalChat.feedPicker');
  const locale = useLocale();
  const pickMeta = usePickMeta();
  const anchor = useChatStore((state) => state.anchor);
  const setAnchor = useChatStore((state) => state.setAnchor);
  const anchorItemId =
    anchor && 'feed_item_id' in anchor ? anchor.feed_item_id : undefined;
  const [picks, setPicks] = useState<FeedPick[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    getChatFeedPicks(locale)
      .then((result) => {
        if (!cancelled) setPicks(result);
      })
      .catch((error) => {
        console.error('Failed to load the feed for the chat', error);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [locale]);

  const shown = useMemo(
    () => (picks ? filterPicks(picks, query, locale) : []),
    [picks, query, locale],
  );

  function handlePick(pick: FeedPick) {
    if (pick.id !== anchorItemId) {
      setAnchor({ feed_item_id: pick.id });
    }
    onPicked();
  }

  return (
    <div className="flex min-h-0 flex-col gap-2 px-4 pb-4 md:px-0 md:pb-0">
      <Input
        type="search"
        placeholder={t('searchPlaceholder')}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label={t('searchLabel')}
      />
      <div className="max-h-[55vh] overflow-y-auto overscroll-contain md:max-h-[60vh]">
        {failed ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {t('loadFailed')}
          </p>
        ) : !picks ? (
          <div className="flex justify-center py-6">
            <LoadingSpinner />
          </div>
        ) : shown.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {picks.length === 0 ? t('empty') : t('noMatch')}
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {shown.map((pick) => {
              const current = pick.id === anchorItemId;
              return (
                <li key={pick.id}>
                  <button
                    type="button"
                    onClick={() => handlePick(pick)}
                    aria-current={current || undefined}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-md p-1.5 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      current && 'bg-muted',
                    )}
                  >
                    <FeedPickThumb pick={pick} className="w-24" />
                    <span className="flex min-w-0 flex-col">
                      <span className="text-xs text-muted-foreground">
                        {pickMeta(pick)}
                      </span>
                      <span className="line-clamp-2 text-sm">
                        {pick.headline}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

export default ChatFeedPicker;
