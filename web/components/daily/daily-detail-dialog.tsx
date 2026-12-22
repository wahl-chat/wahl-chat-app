'use client';

import { useMediaViewer } from '@/components/providers/media-viewer-provider';
import { FEED_CHAT_ENABLED } from '@/lib/daily/chat-handoff';
import { DAILY_THEME_CLASSES } from '@/lib/daily/fonts';
import type { DetailItem } from '@/lib/daily/items';
import { shareItem } from '@/lib/daily/share';
import { cn } from '@/lib/utils';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { ChevronLeftIcon, ShareIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { FOCUS_RING, MUTED_TEXT } from './card-styles';
import {
  AskPanel,
  ItemDetail,
  ItemOverlaySheets,
  useItemContext,
  useItemOverlays,
} from './item-detail';

const ICON_BUTTON = cn(
  FOCUS_RING,
  'flex size-11 items-center justify-center rounded-full hover:bg-[var(--daily-surface)]',
);

type Props = {
  item: DetailItem | null;
  /** Day-relative heat of the item, see `dayHeat`. */
  heat: number | undefined;
  onClose: () => void;
  /** Back leads to the item this one was opened from. */
  backToItem?: boolean;
  /** Off in embedded deployments: they have no menu to withdraw consent from,
   * so they must not ask for it. */
  opinionsEnabled?: boolean;
  /** Set while `item` is its card's part only; see `ItemDetail`. */
  pending?: { failed: boolean; onRetry: () => void };
};

/** On phones the media viewer and the speaker sheet are vaul Drawers, which
 * bring their own copy of Radix: this dialog does not see them as layers
 * above itself, so a tap on a Drawer's backdrop, or Escape, would close both. */
function isViewerLayer(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest('[data-vaul-overlay], [data-vaul-drawer]') !== null
  );
}

/**
 * The opened item: a little more than its card. Full screen on phones, a
 * centred column from md up.
 */
export function DailyDetailDialog({
  item,
  heat,
  onClose,
  backToItem = false,
  opinionsEnabled = true,
  pending,
}: Props) {
  const t = useTranslations('feed');
  const overlays = useItemOverlays(item);
  const { openSpeaker, consentOpen, answerConsent } = overlays;
  const [content, setContent] = useState<HTMLDivElement | null>(null);

  // An outside tap or Escape closes the source viewer, the consent sheet, then
  // the speaker sheet, and only then this view.
  const viewer = useMediaViewer();
  const viewerOpen = viewer?.isOpen ?? false;
  const keepOpen = (event: Event) => {
    if (
      viewerOpen ||
      consentOpen ||
      openSpeaker ||
      isViewerLayer(event.target)
    ) {
      event.preventDefault();
    }
  };
  // Escape reaches this handler first, and suppressing it here also stops
  // the Drawer's own, so the layer above is closed from here.
  const closeLayerAbove = (event: KeyboardEvent) => {
    if (viewerOpen) {
      event.preventDefault();
      viewer?.close();
    } else if (consentOpen) {
      event.preventDefault();
      answerConsent(false);
    } else if (openSpeaker) {
      event.preventDefault();
      overlays.closeSpeaker();
    }
  };
  // Where each item was scrolled to, so going back to one resumes there.
  const scrolled = useRef(new Map<string, number>());
  const body = useRef<HTMLDivElement | null>(null);
  const shownKey = useRef<string | null>(null);
  const key = item?.key ?? null;
  useEffect(() => {
    const previous = shownKey.current;
    shownKey.current = key;
    if (key === null) {
      scrolled.current.clear();
      return;
    }
    const node = body.current;
    if (!node || previous === null || previous === key) {
      return;
    }
    node.scrollTop = scrolled.current.get(key) ?? 0;
    // Another item in the open dialog: screen readers hear its title.
    const title = node.querySelector<HTMLElement>('h2');
    title?.setAttribute('tabindex', '-1');
    title?.focus({ preventScroll: true });
  }, [key]);
  const context = useItemContext(item);

  return (
    <DialogPrimitive.Root
      open={item !== null}
      onOpenChange={(open) => {
        if (!open) {
          // A question left open is a „Nein", or it would reopen with the
          // next item.
          answerConsent(false);
          onClose();
        }
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <DialogPrimitive.Content
          ref={setContent}
          onPointerDownOutside={keepOpen}
          onInteractOutside={keepOpen}
          onEscapeKeyDown={closeLayerAbove}
          className={cn(
            DAILY_THEME_CLASSES,
            // Centred from md up by margins, not translate(-50%): a half-pixel
            // offset blurs the video's native controls in Safari.
            'fixed inset-0 z-50 flex flex-col bg-[var(--daily-canvas)] focus:outline-none md:m-auto md:h-[90dvh] md:w-full md:max-w-screen-sm md:overflow-hidden md:rounded-xl md:border md:border-[var(--daily-border)] md:dark:border-zinc-600',
          )}
        >
          {item && (
            <>
              <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--daily-border)] px-2 py-1.5">
                <DialogPrimitive.Close
                  aria-label={backToItem ? t('back') : t('backToFeed')}
                  className={ICON_BUTTON}
                >
                  <ChevronLeftIcon className="size-6" />
                </DialogPrimitive.Close>
                <DialogPrimitive.Description
                  className={cn('truncate text-[15px]', MUTED_TEXT)}
                >
                  {context}
                </DialogPrimitive.Description>
                <button
                  type="button"
                  aria-label={t('share')}
                  onClick={() => shareItem(item, t('linkCopied'))}
                  className={ICON_BUTTON}
                >
                  <ShareIcon className="size-5" />
                </button>
              </header>
              <div
                key={item.key}
                ref={body}
                onScroll={(event) =>
                  scrolled.current.set(item.key, event.currentTarget.scrollTop)
                }
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-6"
              >
                <ItemDetail
                  item={item}
                  heat={heat}
                  Title={DialogPrimitive.Title}
                  overlays={overlays}
                  opinionsEnabled={opinionsEnabled}
                  pending={pending}
                />
              </div>
              {FEED_CHAT_ENABLED && (
                <AskPanel
                  item={item}
                  className="shrink-0 border-t border-[var(--daily-border)]"
                />
              )}
              {/* Inside this view's React tree, so a tap in the sheet is
                  not an outside tap that would close the view, and portaled
                  into its content, so this view's scroll lock lets the sheet
                  scroll. */}
              <ItemOverlaySheets overlays={overlays} container={content} />
            </>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
