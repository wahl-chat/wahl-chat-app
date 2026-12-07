import { Pointer } from 'lucide-react';
import { useTranslations } from 'next-intl';

/**
 * Asks for the cast: it pops in under the card and points up at it until
 * the card is cast. A hint that faded on its own left players who looked
 * away with nothing telling them what to do. On a touch screen the finger
 * strokes down toward the urn, asking for the drag; elsewhere it taps.
 */
export default function CastHint({ drag }: { drag: boolean }) {
  const t = useTranslations('stimmts.result');
  return (
    <p
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-[-54px] z-10 flex animate-stimmts-hint justify-center"
    >
      {/* In the page's colour with an ink outline, like the urn below it:
          an ink bubble would merge with the ink card it points at. */}
      <span className="relative flex items-center gap-2.5 rounded-full border-2 border-[var(--daily-ink)] bg-[var(--daily-canvas)] py-2 pl-2.5 pr-5 font-display text-[17px] font-bold text-[var(--daily-ink)] shadow-lg">
        {/* The bubble's tail, pointing up at the card. */}
        <span className="absolute -top-[7px] left-1/2 size-3 -translate-x-1/2 rotate-45 rounded-tl-[2px] border-l-2 border-t-2 border-[var(--daily-ink)] bg-[var(--daily-canvas)]" />
        <span className="flex size-8 items-center justify-center rounded-full bg-foreground/10">
          <Pointer
            strokeWidth={2.25}
            className={
              drag
                ? 'size-5 animate-stimmts-drag motion-reduce:animate-none'
                : 'size-5 animate-stimmts-tap motion-reduce:animate-none'
            }
          />
        </span>
        {t(drag ? 'castHintDrag' : 'castHint')}
      </span>
    </p>
  );
}
