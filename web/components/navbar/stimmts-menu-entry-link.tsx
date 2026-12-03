'use client';

import { FOCUS_RING } from '@/components/daily/card-styles';
import { StimmtsMark } from '@/components/stimmts/stimmts-logo';
import { rememberEntry } from '@/lib/stimmts/analytics';
import { cn } from '@/lib/utils';
import Link from 'next/link';

type LinkProps = {
  playedToday: boolean;
  /** Draws the eye once, the first menu open after a finished game. */
  glow: boolean;
  onNavigate?: () => void;
};

/** The menu entry itself, without the switch or the device state. */
export function StimmtsMenuEntryLink({
  playedToday,
  glow,
  onNavigate,
}: LinkProps) {
  return (
    <Link
      href="/stimmts/karten"
      prefetch={false}
      onClick={() => {
        rememberEntry('menu');
        onNavigate?.();
      }}
      className={cn(
        // The menu renders in a portal outside the feed's theme scope, so the
        // entry brings the --daily-* variables its ring, glow and check use.
        'daily-vars',
        FOCUS_RING,
        'relative flex items-center gap-1.5 rounded-md p-2 text-sm text-primary/50 hover:text-primary/70',
        glow && 'animate-stimmts-entry-glow motion-reduce:animate-none',
      )}
    >
      <StimmtsMark className="h-2.5 w-[18px] flex-none" />
      <span className="font-bold text-primary">Stimmt’s?</span>
      {playedToday && (
        <span
          role="img"
          aria-label="heute gespielt"
          className="text-xs font-extrabold text-[var(--daily-yes)]"
        >
          ✓
        </span>
      )}
    </Link>
  );
}

/**
 * The one-time glow is only spent on an entry that is on screen: a claim
 * while the switch is off or unknown would use it up unseen.
 */
export function glowWhenShown(enabled: boolean, claim: () => boolean): boolean {
  return enabled && claim();
}
