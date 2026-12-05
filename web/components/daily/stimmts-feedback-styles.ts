// The look of the Stimmt's? feedback card, apart from the card itself so it
// can be checked without loading the card's data hooks.
import { cn } from '@/lib/utils';
import { FOCUS_RING } from './card-styles';

/** An edge that holds on the raised grey in both themes. */
const RAISED_EDGE =
  'border-[color-mix(in_srgb,var(--daily-ink)_25%,var(--daily-surface))]';

/**
 * The card floats over the feed, so it takes the raised grey and a stronger
 * edge than the feed's cards: in the page colour it read as one more card,
 * and in dark mode its shadow does not show. `!`: the root also carries
 * `.daily-theme`, whose background rule comes after Tailwind's utilities.
 */
export const FEEDBACK_SURFACE = cn(
  'rounded-xl border !bg-[var(--daily-surface)]',
  RAISED_EDGE,
);

/**
 * Both answers share this one look: one that stood out would nudge the
 * answer. They sit in the page colour, raised from the grey.
 */
export const ANSWER_BUTTON = cn(
  'min-h-11 flex-1 rounded-full border bg-[var(--daily-canvas)] px-4 text-sm font-semibold text-[var(--daily-ink)] hover:bg-[var(--daily-border)]',
  RAISED_EDGE,
  FOCUS_RING,
);
