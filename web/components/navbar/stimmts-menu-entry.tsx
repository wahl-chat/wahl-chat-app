'use client';

import { claimEntryGlow } from '@/lib/stimmts/menu-hint';
import { useStimmtsStatus } from '@/lib/stimmts/use-stimmts-status';
import { useEffect, useRef, useState } from 'react';
import { StimmtsMenuEntryLink, glowWhenShown } from './stimmts-menu-entry-link';

type Props = {
  /** The server's reading of the switch, for pages that have one. */
  serverEnabled?: boolean;
  playedToday: boolean;
  mobileClose?: () => void;
};

function browserLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Only while the game is switched on. The live switch decides once it
 * answers; while it loads or cannot be reached, the server's reading (or off,
 * on pages without one) holds, so a switched-off game never shows an entry.
 */
function StimmtsMenuEntry({ serverEnabled, playedToday, mobileClose }: Props) {
  const { state } = useStimmtsStatus();
  const enabled =
    state.kind === 'known' ? state.status.enabled : (serverEnabled ?? false);
  const [glow, setGlow] = useState(false);
  // A ref, so a development remount does not claim twice and lose the glow.
  const claimed = useRef(false);

  useEffect(() => {
    if (claimed.current || !enabled) {
      return;
    }
    claimed.current = true;
    setGlow(
      glowWhenShown(enabled, () => claimEntryGlow(browserLocalStorage())),
    );
  }, [enabled]);

  if (!enabled) {
    return null;
  }
  return (
    <StimmtsMenuEntryLink
      playedToday={playedToday}
      glow={glow}
      onNavigate={mobileClose}
    />
  );
}

export default StimmtsMenuEntry;
