import type { ShareMethod } from '@/lib/stimmts/analytics';
import { shareUrl } from '@/lib/stimmts/share';
import {
  type ShareOutcome,
  browserShareEnv,
  shareText,
} from '@/lib/stimmts/share-action';
import { cn } from '@/lib/utils';
import { Share } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import PillButton from './pill-button';

const COPIED_MESSAGE_MS = 2500;

type Props = {
  /** The text to share, around the link it is given. */
  text: (url: string) => string;
  /** The result's part of the link; without it the link is the bare game. */
  query?: string;
  onShared?: (method: ShareMethod) => void;
  /** Without the icon and with tighter padding, to sit beside another pill. */
  textOnly?: boolean;
  /**
   * Sits beside the pill in one centered row. The failure text goes below
   * the whole row, so it never pushes the buttons apart.
   */
  actions?: ReactNode;
};

/**
 * "Ergebnis teilen": on phones the share sheet gets the text; elsewhere the
 * text is copied. The chat app draws the preview from the link in it.
 */
function ShareButton({
  text,
  query,
  onShared,
  textOnly = false,
  actions,
}: Props) {
  const [outcome, setOutcome] = useState<ShareOutcome | null>(null);
  // What was last shared, for the player to copy by hand if that failed.
  const [shared, setShared] = useState('');
  const resetTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  useEffect(() => () => clearTimeout(resetTimer.current), []);

  // The link is built on tap, from the page's own address: the button is
  // also drawn on the server, where there is no address to read.
  const handleClick = async () => {
    const shareable = text(shareUrl(window.location, query));
    setShared(shareable);
    const result = await shareText(shareable, browserShareEnv());
    setOutcome(result);
    if (result === 'shared' || result === 'copied') {
      onShared?.(result === 'shared' ? 'share' : 'copy');
    }
    clearTimeout(resetTimer.current);
    if (result === 'copied') {
      resetTimer.current = setTimeout(
        () => setOutcome(null),
        COPIED_MESSAGE_MS,
      );
    }
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <PillButton
          onClick={handleClick}
          className={cn(
            // 44px tall and about 150px wide at 16px text: beside "Stil
            // ändern" the pair fits one row at 375px.
            textOnly && 'h-11 px-[18px] text-base font-semibold',
          )}
        >
          {outcome === 'copied' ? (
            'Kopiert ✓'
          ) : (
            <>
              {!textOnly && <Share aria-hidden strokeWidth={2.25} />}
              Ergebnis teilen
            </>
          )}
        </PillButton>
        {actions}
      </div>
      {/* The button's new label alone is not announced. */}
      <p role="status" className="sr-only">
        {outcome === 'copied' ? 'Ergebnis kopiert' : ''}
      </p>
      {outcome === 'failed' && (
        <>
          <p className="text-sm text-[var(--daily-muted)]">
            Das Kopieren hat nicht geklappt. Markiere den Text und kopiere ihn
            selbst:
          </p>
          <textarea
            readOnly
            value={shared}
            rows={4}
            className="w-full rounded-md border border-[var(--daily-border)] bg-[var(--daily-canvas)] p-2 text-sm"
            onFocus={(event) => event.currentTarget.select()}
          />
        </>
      )}
    </div>
  );
}

export default ShareButton;
