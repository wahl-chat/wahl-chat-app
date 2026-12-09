// A Stimmkarte is drawn in ink (white on the dark page, black on the light
// one), wherever it appears: waiting above the urn, in the deck, and lying
// in the urn. It reads as a card to pick up rather than one more panel of
// the page, and it is the same colour on its way through the slot as on the
// pile. Tailwind only finds whole class names, so they are spelled out.

/** The card's body: ink with the page's colour as its text. */
export const INK_CARD =
  'rounded-xl border border-[var(--daily-ink)] bg-[var(--daily-ink)] text-[var(--daily-canvas)]';

/**
 * Secondary text on the card. The page's muted grey is made for the page;
 * this one is mixed from the two theme colours, so it keeps its contrast on
 * ink in every theme.
 */
/** How much of the page colour the grey takes, in percent. */
export const INK_MUTED_SHARE = 75;

export const INK_MUTED =
  '[color:color-mix(in_srgb,var(--daily-canvas)_75%,var(--daily-ink))]';

/** A thin rule across the card. */
export const INK_RULE =
  '[border-top-color:color-mix(in_srgb,var(--daily-canvas)_80%,var(--daily-ink))]';
