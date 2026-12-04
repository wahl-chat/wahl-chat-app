import StimmtsGame from '@/components/stimmts/stimmts-game';
import { getStimmtsContent } from '@/lib/firebase/firebase-server';
import { requestOrigin } from '@/lib/request-origin';
import { resolveLocale } from '@/lib/seo';
import { berlinDate } from '@/lib/stimmts/berlin-time';
import { puzzleCount } from '@/lib/stimmts/content';
import { STIMMTS_FONT_CLASSES } from '@/lib/stimmts/fonts';
import { isPreviewEnabled } from '@/lib/stimmts/preview';
import { stimmtsShareMetadata } from '@/lib/stimmts/share-metadata';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({
  params: routeParams,
  searchParams,
}: Props): Promise<Metadata> {
  const [{ locale: rawLocale }, params, content, origin] = await Promise.all([
    routeParams,
    searchParams,
    getStimmtsContent(),
    requestOrigin(),
  ]);
  const locale = resolveLocale(rawLocale);
  const t = await getTranslations({ locale, namespace: 'stimmts.meta' });
  return stimmtsShareMetadata({
    params,
    origin,
    puzzleCount: content ? puzzleCount(content) : null,
    today: berlinDate(new Date()),
    locale,
    texts: {
      title: t('title'),
      description: t('description'),
      imageAlt: t('imageAlt'),
    },
  });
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
