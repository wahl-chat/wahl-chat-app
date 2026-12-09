'use client';

import { styleButtonLabel } from '@/lib/stimmts/style-sheet-view';
import { useStimmtsStyle } from '@/lib/stimmts/style-store';
import { cn } from '@/lib/utils';
import { Palette } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import PillButton from './pill-button';
import StyleSheet from './style-sheet';

/**
 * Opens the style sheet from the result screen. The red dot stays until the
 * sheet has been opened once after a style unlocked.
 */
function StyleButton() {
  const t = useTranslations('stimmts.style');
  const locale = useLocale();
  const { fresh } = useStimmtsStyle();
  const [open, setOpen] = useState(false);
  const hasFresh = fresh.length > 0;

  return (
    <>
      <PillButton
        type="button"
        variant="outline"
        aria-label={styleButtonLabel(hasFresh, locale)}
        onClick={() => setOpen(true)}
        className={cn(
          'relative h-11 gap-2 self-center border border-[var(--daily-border)] bg-[var(--daily-surface)] px-4 text-[15px] text-[var(--daily-ink)] hover:bg-[var(--daily-surface)] [&_svg]:size-4',
        )}
      >
        <Palette aria-hidden strokeWidth={2.25} />
        {t('change')}
        {hasFresh && (
          <span
            aria-hidden
            className="absolute -right-1 -top-1 size-[9px] rounded-full bg-brand-red"
          />
        )}
      </PillButton>
      <StyleSheet open={open} onOpenChange={setOpen} />
    </>
  );
}

export default StyleButton;
