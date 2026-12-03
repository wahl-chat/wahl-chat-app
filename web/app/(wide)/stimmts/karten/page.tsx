import DeckPage from '@/components/stimmts/deck-page';
import { STIMMTS_FONT_CLASSES } from '@/lib/stimmts/fonts';
import { isPreviewEnabled } from '@/lib/stimmts/preview';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Deine Stimmkarten · Stimmt’s?',
  // Stays out of search results, like the game itself.
  robots: 'noindex',
};

function DeckRoute() {
  const previewEnabled = isPreviewEnabled({
    vercelEnv: process.env.VERCEL_ENV,
    nodeEnv: process.env.NODE_ENV,
    flag: process.env.NEXT_PUBLIC_STIMMTS_PREVIEW,
  });
  return (
    <div className={STIMMTS_FONT_CLASSES}>
      <DeckPage previewEnabled={previewEnabled} />
    </div>
  );
}

export default DeckRoute;
