import type { Locale } from '@/i18n/locales';

type Wordmark = {
  /** File stem under `/images/hallo-politik/`: `hallo-politik_{stem}_{light|dark}.svg`
   * and `og_{stem}.png`. */
  stem: string;
  /** The SVG's viewBox size. */
  width: number;
  height: number;
  /** How far the middle of the POLITIK line sits below the artwork's middle,
   * as a fraction of its height. The greeting's bubble differs in height
   * between languages, so this does too; POLITIK itself does not. */
  politikMiddle: number;
};

/**
 * The Hallo Politik wordmark greets in the page's language. Einfache Sprache
 * greets in German.
 */
const WORDMARKS: Record<Locale, Wordmark> = {
  de: { stem: 'de', width: 1450, height: 704.5, politikMiddle: 0.308 },
  'de-simple': { stem: 'de', width: 1450, height: 704.5, politikMiddle: 0.308 },
  en: { stem: 'en', width: 1450, height: 704.5, politikMiddle: 0.308 },
  pl: { stem: 'pl', width: 1450, height: 788.5, politikMiddle: 0.328 },
  tr: { stem: 'tr', width: 1420.76, height: 599.25, politikMiddle: 0.273 },
  uk: { stem: 'uk', width: 1445.59, height: 688.62, politikMiddle: 0.303 },
  ar: { stem: 'ar', width: 1450, height: 770, politikMiddle: 0.323 },
};

const DIR = '/images/hallo-politik';

export function wordmark(locale: Locale) {
  const { stem, width, height, politikMiddle } = WORDMARKS[locale];
  return {
    light: `${DIR}/hallo-politik_${stem}_light.svg`,
    dark: `${DIR}/hallo-politik_${stem}_dark.svg`,
    width,
    height,
    /** The POLITIK line's drop below the middle as a fraction of the
     * rendered width, so it scales with a wordmark sized by width. */
    politikDrop: (politikMiddle * height) / width,
  };
}

/** The 1200×630 link-preview image, a path from the site root. */
export function wordmarkPreviewPath(locale: Locale): string {
  return `${DIR}/og_${WORDMARKS[locale].stem}.png`;
}
