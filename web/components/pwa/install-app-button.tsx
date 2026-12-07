'use client';

import { useAnonymousAuth } from '@/components/anonymous-auth';
import Logo from '@/components/chat/logo';
import { FOCUS_RING } from '@/components/daily/card-styles';
import { useInstallState } from '@/components/pwa/pwa-install-provider';
import { trackGuideOpened } from '@/lib/pwa/analytics';
import { detectPlatform } from '@/lib/pwa/detect';
import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { InstallGuideDialog } from './install-guide-dialog';

/**
 * "Installier die App" in the feed header. Hidden in CSS inside the installed
 * app, where display-mode is standalone from the first paint; a JS check
 * would flash the button until hydration.
 */
// Below these widths the label shortens to „App“, so the header still fits
// beside the wordmark; a signed-in reader's avatar takes another 40px.
// Whole class names, so Tailwind finds them.
const LABEL = {
  full: { guest: 'max-[379px]:hidden', member: 'max-[429px]:hidden' },
  short: {
    guest: 'hidden max-[379px]:inline',
    member: 'hidden max-[429px]:inline',
  },
};

export function InstallAppButton({ className }: { className?: string }) {
  const t = useTranslations('pwa');
  const { canOneTap } = useInstallState();
  // The root layout seeds the auth state, so this holds on first paint.
  const { user } = useAnonymousAuth();
  const width = user && !user.isAnonymous ? 'member' : 'guest';
  const [open, setOpen] = useState(false);

  const openGuide = () => {
    trackGuideOpened(
      detectPlatform({
        userAgent: navigator.userAgent,
        maxTouchPoints: navigator.maxTouchPoints,
      }),
      canOneTap,
    );
    setOpen(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={openGuide}
        aria-label={t('button')}
        className={cn(
          FOCUS_RING,
          'flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--daily-ink)] px-3 text-[14px] font-semibold text-[var(--daily-canvas)] sm:gap-2 sm:px-4 sm:text-[15px] [@media(display-mode:standalone)]:hidden',
          className,
        )}
      >
        <span aria-hidden>
          <Logo
            variant="small"
            className="size-4 text-[var(--daily-canvas)] sm:size-[18px]"
          />
        </span>
        <span className={LABEL.full[width]}>{t('button')}</span>
        <span className={LABEL.short[width]}>{t('buttonShort')}</span>
      </button>
      <InstallGuideDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
