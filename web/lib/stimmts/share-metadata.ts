import type { Metadata } from 'next';
import {
  SHARE_FORMATS,
  parseShareParams,
  parseShareStyle,
  shareImagePath,
} from './share-image';

const TITLE = 'Stimmt’s?';
const DESCRIPTION =
  'Das tägliche Quiz von wahl.chat: Wie haben die Parteien im Bundestag abgestimmt?';

type Params = Record<string, string | string[] | undefined>;

/** A single value only: a repeated parameter counts as missing. */
function single(params: Params, key: string): string | null {
  const value = params[key];
  return typeof value === 'string' ? value : null;
}

/**
 * What a chat app shows for a link to the game. A shared result links here
 * with its number, score, day and style (?n=…&s=…&d=…&t=…), and its preview
 * shows that card in that style; the plain link shows the game's own card,
 * which names no day, so it is right whether or not the game is running.
 *
 * The image is named on `origin`, the address the request came in on, so a
 * link shared from dev previews with dev's image. The title is absolute, or
 * the root layout's template appends the site's name. There is no `og:url`:
 * chat apps re-read the page at that address, and the root layout's is the
 * bare home page.
 */
export function stimmtsShareMetadata({
  params,
  origin,
  puzzleCount,
  today,
}: {
  params: Params;
  /** The address the request came in on. */
  origin: string;
  /** How many puzzles exist; null when they could not be read. */
  puzzleCount: number | null;
  today: string;
}): Metadata {
  const query = new URLSearchParams({ f: 'link' });
  for (const key of ['n', 's', 'd']) {
    const value = single(params, key);
    if (value !== null) {
      query.set(key, value);
    }
  }
  // Without the puzzles no number can be checked, so the plain card shows.
  const result =
    puzzleCount === null
      ? undefined
      : parseShareParams(query, puzzleCount, today)?.result;
  const style = parseShareStyle(single(params, 't'));
  const path = shareImagePath('link', result && { ...result, style });
  const image = {
    url: new URL(path, origin).toString(),
    ...SHARE_FORMATS.link,
    alt: 'Stimmt’s?, das tägliche Quiz von wahl.chat',
  };

  return {
    title: TITLE,
    description: DESCRIPTION,
    // Stays out of search results until the game is released.
    robots: 'noindex',
    openGraph: {
      title: { absolute: TITLE },
      description: DESCRIPTION,
      images: [image],
    },
    twitter: { card: 'summary_large_image', images: [image] },
  };
}
