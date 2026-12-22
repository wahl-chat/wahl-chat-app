'use client';

import { ContextIcon } from '@/components/context-icon';
import {
  useContexts,
  useCurrentContext,
} from '@/components/providers/context-provider';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useRouter } from '@/i18n/navigation';
import type { Context } from '@/lib/firebase/firebase.types';
import { formatDate } from '@/lib/utils';
import { CheckIcon, ChevronDownIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState } from 'react';

type ContextSwitcherProps = {
  buildHref: (contextId: string) => string;
  /** Which part of the app the switch leaves; it picks the confirmation copy. */
  area: 'chat' | 'swiper';
  filter?: (context: Context) => boolean;
};

function ContextSwitcher({ buildHref, area, filter }: ContextSwitcherProps) {
  const t = useTranslations('context.switcher');
  const locale = useLocale();
  const currentContext = useCurrentContext();
  const contexts = useContexts();
  const selectableContexts = filter ? contexts.filter(filter) : contexts;
  const router = useRouter();
  const [pendingContextId, setPendingContextId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const isNavigatingRef = useRef(false);

  const handleContextSelect = (contextId: string) => {
    if (contextId !== currentContext.context_id) {
      setPendingContextId(contextId);
      setDialogOpen(true);
    }
  };

  const handleConfirmChange = () => {
    if (isNavigatingRef.current || !pendingContextId) return;
    isNavigatingRef.current = true;

    const contextToNavigate = pendingContextId;
    setDialogOpen(false);
    setTimeout(() => {
      router.push(buildHref(contextToNavigate));
    }, 0);
  };

  const handleDialogOpenChange = (open: boolean) => {
    setDialogOpen(open);
    if (!open && !isNavigatingRef.current) {
      setPendingContextId(null);
    }
  };

  const handleCancelChange = () => {
    setDialogOpen(false);
    setPendingContextId(null);
  };

  const pendingContext = pendingContextId
    ? selectableContexts.find((c) => c.context_id === pendingContextId)
    : null;

  const formattedDate = formatDate(currentContext.date, locale, 'medium');

  if (selectableContexts.length <= 1) {
    return (
      <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <ContextIcon context={currentContext} className="size-5" />
        <span className="max-w-[100px] truncate text-xs sm:max-w-none">
          {currentContext.name}
        </span>
      </div>
    );
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="flex h-12 min-w-0 max-w-full grow items-center gap-4 px-2 md:!min-w-64"
            title={currentContext.name}
          >
            <ContextIcon context={currentContext} className="size-5 shrink-0" />
            <div className="flex min-w-0 grow flex-col items-start gap-1">
              <span className="w-full truncate text-start text-xs font-medium leading-none">
                {currentContext.name}
              </span>
              {formattedDate && (
                <span className="text-[10px] leading-none text-muted-foreground">
                  {formattedDate}
                </span>
              )}
            </div>
            <ChevronDownIcon className="size-3 shrink-0" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          className="w-[var(--radix-popper-anchor-width)] md:w-64"
        >
          {selectableContexts.map((ctx) => {
            const ctxDate = formatDate(ctx.date, locale, 'medium');
            const isSelected = ctx.context_id === currentContext.context_id;

            return (
              <DropdownMenuItem
                key={ctx.context_id}
                onClick={() => handleContextSelect(ctx.context_id)}
                className="flex cursor-pointer items-center gap-2 py-2"
              >
                <ContextIcon context={ctx} className="size-5" />
                <div className="flex flex-1 flex-col">
                  <span className="font-medium">{ctx.name}</span>
                  {ctxDate && (
                    <span className="text-xs text-muted-foreground">
                      {ctxDate}
                      {ctx.location_name && ` · ${ctx.location_name}`}
                    </span>
                  )}
                </div>
                {isSelected && (
                  <CheckIcon className="size-4 shrink-0 text-primary" />
                )}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={dialogOpen} onOpenChange={handleDialogOpenChange}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingContext
                ? t.rich('descriptionWithTarget', {
                    area,
                    election: pendingContext.name,
                    name: (chunks) => (
                      <span className="font-medium text-foreground">
                        {chunks}
                      </span>
                    ),
                  })
                : t('description', { area })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={handleCancelChange}>
              {t('cancel')}
            </AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmChange}>
              {t('confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export default ContextSwitcher;
