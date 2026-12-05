import {
  ResponsiveDialog,
  ResponsiveDialogClose,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
} from '@/components/chat/responsive-drawer-dialog';
import { FOCUS_RING } from '@/components/daily/card-styles';
import { DAILY_THEME_CLASSES } from '@/lib/daily/fonts';
import { STIMMTS_FONT_CLASSES } from '@/lib/stimmts/fonts';
import { cn } from '@/lib/utils';
import { Info } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import PillButton from './pill-button';

const SEEN_KEY = 'stimmts:intro-seen';

const STEPS = ['step1', 'step2', 'step3', 'step4'] as const;

// Only a convenience: without storage the intro simply shows again.
function wasSeen(): boolean {
  try {
    return window.localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

function markSeen() {
  try {
    window.localStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Nothing to remember it in.
  }
}

type Props = {
  /** Opens by itself for a player who has not seen it yet. */
  autoOpen: boolean;
};

/**
 * The rules, behind the (i) beside the logo: shown once to a new player, and
 * there to reopen. It says up front that the votes can be months old, so an older
 * puzzle does not read as stale news.
 */
function HowToPlay({ autoOpen }: Props) {
  const t = useTranslations('stimmts');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (autoOpen && !wasSeen()) {
      setOpen(true);
    }
  }, [autoOpen]);

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      markSeen();
    }
  };

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogTrigger asChild>
        {/* 44 px to tap, pulled into the card's padding so the row stays as
            tall as the logo. */}
        <button
          type="button"
          aria-label={t('howTo.title')}
          className={cn(
            FOCUS_RING,
            '-my-3 -mr-3 ml-auto inline-flex size-11 flex-none items-center justify-center rounded-full text-[var(--daily-muted)] transition-colors hover:text-[var(--daily-ink)]',
          )}
        >
          <Info aria-hidden strokeWidth={2} className="size-[18px]" />
        </button>
      </ResponsiveDialogTrigger>
      {/* A portal leaves the page's theme behind, so the dialog sets it again. */}
      <ResponsiveDialogContent
        className={cn(
          DAILY_THEME_CLASSES,
          STIMMTS_FONT_CLASSES,
          'border-[var(--daily-border)] bg-[var(--daily-canvas)] pb-6',
        )}
      >
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle className="font-display text-2xl font-extrabold tracking-[-0.02em]">
            {t('howTo.title')}
          </ResponsiveDialogTitle>
          <ResponsiveDialogDescription className="text-[var(--daily-muted)]">
            {t('question')}
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ol className="flex flex-col gap-4 px-4 md:px-0">
          {STEPS.map((step, index) => (
            <li key={step} className="flex gap-3">
              <span className="font-display text-xl font-extrabold tabular-nums leading-6">
                {index + 1}
              </span>
              <span>{t(`howTo.${step}`)}</span>
            </li>
          ))}
        </ol>
        <ResponsiveDialogClose asChild>
          <PillButton className="mt-2 justify-self-center">
            {t('howTo.ok')}
          </PillButton>
        </ResponsiveDialogClose>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

export default HowToPlay;
