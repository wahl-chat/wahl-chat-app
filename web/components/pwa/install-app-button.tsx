'use client';

import Logo from '@/components/chat/logo';
import { FOCUS_RING } from '@/components/daily/card-styles';
import { browserStorage, claimOnce } from '@/lib/browser-storage';
import { displayMode } from '@/lib/pwa/display-mode';
import { withoutInstallParam } from '@/lib/pwa/install-link';
import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { InstallGuideDialog } from './install-guide-dialog';
import { useInstallGuide } from './use-install-guide';

const NUDGED_KEY = 'pwa:button-nudged';

/**
 * "App installieren" in the feed header, its one filled button. Hidden in CSS
 * inside the installed app (`.pwa-browser-only`, from a mark set before the
 * first paint); a JS check would flash the button until hydration. Its logo
 * moves once, on this browser's first visit, and never again.
 */
export function InstallAppButton({ className }: { className?: string }) {
  const t = useTranslations('pwa');
  const { open, setOpen, openGuide } = useInstallGuide();
  const [nudge, setNudge] = useState(false);

  const openFromLink = useRef(() => openGuide('qr'));
  useEffect(() => {
    const href = withoutInstallParam(window.location.href);
    if (href) {
      window.history.replaceState(window.history.state, '', href);
      // Android can open the site's links in the installed app itself.
      if (displayMode() === 'browser') {
        openFromLink.current();
      }
      return;
    }
    const storage = browserStorage();
    setNudge(storage !== null && claimOnce(storage, NUDGED_KEY));
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => openGuide('header')}
        className={cn(
          FOCUS_RING,
          'flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-[var(--daily-ink)] pl-3 pr-4 text-[14px] font-semibold text-[var(--daily-canvas)] transition-opacity hover:opacity-90 sm:text-[15px] pwa-browser-only',
          className,
        )}
      >
        <span aria-hidden className={cn(nudge && 'install-nudge')}>
          <Logo
            variant="small"
            className="size-[18px] text-[var(--daily-canvas)]"
          />
        </span>
        {t('button')}
      </button>
      <InstallGuideDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
