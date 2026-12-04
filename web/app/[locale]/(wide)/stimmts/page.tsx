import StimmtsGame from '@/components/stimmts/stimmts-game';
import { getStimmtsContent } from '@/lib/firebase/firebase-server';
import { resolveLocale } from '@/lib/seo';
import { berlinDate } from '@/lib/stimmts/berlin-time';
import { puzzleCount } from '@/lib/stimmts/content';
import { STIMMTS_FONT_CLASSES } from '@/lib/stimmts/fonts';
import { isPreviewEnabled } from '@/lib/stimmts/preview';
import {
  SHARE_FORMATS,
  parseShareParams,
  shareImagePath,
} from '@/lib/stimmts/share-image';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * A shared result links here with its number, score and day (?n=…&s=…&d=…),
 * and its preview shows that card; the plain link shows the game's own card,
 * which names no day, so it is right whether or not the game is running.
 */
export async function generateMetadata({
  params: routeParams,
  searchParams,
}: Props): Promise<Metadata> {
  const [{ locale: rawLocale }, params, content] = await Promise.all([
    routeParams,
    searchParams,
    getStimmtsContent(),
  ]);
  const locale = resolveLocale(rawLocale);
  const t = await getTranslations({ locale, namespace: 'stimmts.meta' });
  const query = new URLSearchParams({ f: 'link' });
  for (const key of ['n', 's', 'd']) {
    const value = params[key];
    if (typeof value === 'string') {
      query.set(key, value);
    }
  }
  // Without the puzzles no number can be checked, so the plain card shows.
  const result = content
    ? parseShareParams(query, puzzleCount(content), berlinDate(new Date()))
        ?.result
    : undefined;
  // The preview speaks the page's language, title included.
  const image = {
    url: shareImagePath('link', result, locale),
    ...SHARE_FORMATS.link,
    alt: t('imageAlt'),
  };

  return {
    title: t('title'),
    description: t('description'),
    // Stays out of search results until the game is released.
    robots: 'noindex',
    openGraph: {
      title: t('title'),
      description: t('description'),
      images: [image],
    },
    twitter: { card: 'summary_large_image', images: [image] },
  };
}

async function StimmtsPage() {
  const previewEnabled = isPreviewEnabled({
    vercelEnv: process.env.VERCEL_ENV,
    nodeEnv: process.env.NODE_ENV,
    flag: process.env.NEXT_PUBLIC_STIMMTS_PREVIEW,
  });
  const content = await getStimmtsContent();
  return (
    <div className={STIMMTS_FONT_CLASSES}>
      <StimmtsGame previewEnabled={previewEnabled} content={content} />
    </div>
  );
}

export default StimmtsPage;
