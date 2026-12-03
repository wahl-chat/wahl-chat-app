/**
 * Which optional parts the result screen shows. Kept apart from the
 * component so the rules read in one place.
 */
export function resultSections({
  cast,
  chatEnabled,
  chatAnswersLive,
  preview,
  past,
  missed,
}: {
  /** Today's Stimmkarte is in the urn. */
  cast: boolean;
  /** The chat switch (`STIMMTS_CHAT_ENABLED`). */
  chatEnabled: boolean;
  /** The card's answers come from the general chat, not the placeholder. */
  chatAnswersLive: boolean;
  /** The server-decided preview mode of the page. */
  preview: boolean;
  /** A day before today, opened from the Wahlperiode or the deck. */
  past: boolean;
  /** That past day was never finished: there is no score to show. */
  missed: boolean;
}) {
  return {
    // Until the card is cast, the Stimmkarte itself shows the score; the
    // bottom card would repeat it. A past day keeps its card on screen, so
    // the row would repeat it there too (and a missed day has no score).
    scoreRow: cast && !past && !missed,
    // Outside preview both switches must agree, so flipping the visibility
    // switch alone can never show players the placeholder answer. Preview
    // shows the card ahead of them so it can be reviewed.
    chatCard: (chatEnabled && chatAnswersLive) || preview,
    // Casting and the cards counted in the urn are about today only.
    urn: !past,
    // The share link and the challenge are tied to today's date.
    share: !past,
  };
}
