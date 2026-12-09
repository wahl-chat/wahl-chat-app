'use client';

import {
  type ActiveMedia,
  SourceMediaViewer,
  SourceRow,
} from '@/components/chat/source-media';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { Source } from '@/lib/stores/chat-store.types';
import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useState } from 'react';
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
} from './responsive-drawer-dialog';

/** A source plus the number shown on its badge (1-based, matches the in-text pill). */
export type NumberedSource = {
  source: Source;
  displayNumber: number;
};

type Props = {
  /** The exact trigger button for this surface (chat vs agent keep their own styling). */
  trigger: ReactNode;
  /** Sources cited in the answer, in citation order. */
  referenced: NumberedSource[];
  /** Sources retrieved but not cited. */
  notReferenced: NumberedSource[];
  /** Optional badge styling override (the agent flow tints its badges). */
  badgeClassName?: string;
};

/**
 * The shared "Quellen" dialog: a trigger button, then either the source list
 * (referenced + additionally-analyzed) or the in-page media viewer for a picked
 * source. Extracted so the chat and agent sources buttons share ONE dialog shell,
 * media-viewer wiring, and copy instead of duplicating ~70 lines each.
 */
export function SourcesDialog({
  trigger,
  referenced,
  notReferenced,
  badgeClassName,
}: Props) {
  const t = useTranslations('sources.dialog');
  const [activeMedia, setActiveMedia] = useState<ActiveMedia | null>(null);

  // Cited web results from outside the preferred outlets get their own heading.
  const own = referenced.filter((i) => i.source.preferred_outlet !== false);
  const external = referenced.filter(
    (i) => i.source.preferred_outlet === false,
  );

  const renderRow = (item: NumberedSource, prefix: string) => (
    <SourceRow
      key={`${prefix}-${item.displayNumber}`}
      source={item.source}
      displayNumber={item.displayNumber}
      badgeClassName={badgeClassName}
      onOpenMedia={setActiveMedia}
    />
  );

  return (
    <ResponsiveDialog
      onOpenChange={(open) => {
        if (!open) setActiveMedia(null);
      }}
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <ResponsiveDialogTrigger asChild>{trigger}</ResponsiveDialogTrigger>
        </TooltipTrigger>
        <TooltipContent>{t('title')}</TooltipContent>
      </Tooltip>
      <ResponsiveDialogContent
        className={cn(
          'flex max-h-[95dvh] flex-col',
          // Widen for document/video viewing so a PDF is legible; keep the list narrow.
          activeMedia && 'md:max-w-3xl',
        )}
      >
        {activeMedia ? (
          <>
            <ResponsiveDialogHeader className="sr-only">
              <ResponsiveDialogTitle>{activeMedia.title}</ResponsiveDialogTitle>
              <ResponsiveDialogDescription>
                {t('viewerDescription')}
              </ResponsiveDialogDescription>
            </ResponsiveDialogHeader>
            <SourceMediaViewer
              media={activeMedia}
              onBack={() => setActiveMedia(null)}
            />
          </>
        ) : (
          <>
            <ResponsiveDialogHeader>
              <ResponsiveDialogTitle>{t('title')}</ResponsiveDialogTitle>
              <ResponsiveDialogDescription>
                {t('description')}
              </ResponsiveDialogDescription>
            </ResponsiveDialogHeader>

            <div className="flex grow flex-col overflow-y-auto p-4 md:p-0">
              {own.length > 0 && (
                <p className="text-sm font-bold">{t('referenced')}</p>
              )}
              {own.map((item) => renderRow(item, 'ref'))}
              {external.length > 0 && (
                <p
                  className={cn('text-sm font-bold', own.length > 0 && 'mt-4')}
                >
                  {t('external')}
                </p>
              )}
              {external.map((item) => renderRow(item, 'ext'))}
              {notReferenced.length > 0 && (
                <p
                  className={cn(
                    'text-sm font-bold',
                    referenced.length > 0 && 'mt-4',
                  )}
                >
                  {t('notReferenced')}
                </p>
              )}
              {notReferenced.map((item) => renderRow(item, 'notref'))}
            </div>
          </>
        )}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
