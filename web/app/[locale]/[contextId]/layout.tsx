import { ContextProvider } from '@/components/providers/context-provider';
import { redirectLocalized } from '@/i18n/server-navigation';
import { DEFAULT_CONTEXT_ID } from '@/lib/constants';
import { looksLikeContextId } from '@/lib/context-id';
import { electionContexts } from '@/lib/elections';
import {
  getContext,
  getContexts,
  getPartiesForContext,
} from '@/lib/firebase/firebase-server';
import { buildContextMetadata, resolveLocale } from '@/lib/seo';
import { shuffleArray } from '@/lib/utils';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

// Page is not the photocopy: election config is cached in unstable_cache and
// busted by tag on seed. ISR here would snapshot empty party lists again.
export const dynamic = 'force-dynamic';

type Props = {
  children: React.ReactNode;
  params: Promise<{
    contextId: string;
  }>;
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; contextId: string }>;
}): Promise<Metadata> {
  const { locale, contextId } = await params;
  const context = await getContext(contextId);

  if (!context) {
    // The page body redirects to the default context, so this URL must not be indexed.
    return { robots: 'noindex, nofollow' };
  }

  return buildContextMetadata(context, { locale: resolveLocale(locale) });
}

async function ContextLayout({ children, params }: Props) {
  const { contextId } = await params;

  const [context, contexts, parties] = await Promise.all([
    getContext(contextId),
    getContexts(),
    getPartiesForContext(contextId),
  ]);

  if (!context) {
    // This route catches every top-level path, so most misses were never an
    // election; sending those to one is a soft 404. Only a stale election
    // link is worth redirecting to the default.
    // Comparing with DEFAULT_CONTEXT_ID avoids an infinite redirect loop if the
    // default context does not exist either.
    if (!looksLikeContextId(contextId) || contextId === DEFAULT_CONTEXT_ID) {
      notFound();
    }
    return redirectLocalized(`/${DEFAULT_CONTEXT_ID}`);
  }

  // Shuffle per request for fair display order. The party *list* is cached;
  // the order is not.
  const shuffledParties = shuffleArray(parties);

  // The WebPage node is emitted per page, not here: it carries a URL and an @id,
  // and every route under this layout (/session, /swiper, /share, /sources) would
  // otherwise declare the same node while living at a different URL.
  return (
    <ContextProvider
      context={context}
      contexts={electionContexts(contexts)}
      parties={shuffledParties}
    >
      {children}
    </ContextProvider>
  );
}

export default ContextLayout;
