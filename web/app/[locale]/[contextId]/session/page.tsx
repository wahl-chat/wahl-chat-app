import ChatView from '@/components/chat/chat-view';
import { redirectLocalized } from '@/i18n/server-navigation';
import { chatAnchorFromParams, chatPresetFromParam } from '@/lib/chat-anchor';
import { GENERAL_CONTEXT_ID } from '@/lib/constants';
import {
  getContext,
  getPartiesForContext,
} from '@/lib/firebase/firebase-server';
import {
  generalChatMetadata,
  isGeneralChatEntry,
  resolveLocale,
} from '@/lib/seo';
import { generateOgImageUrl } from '@/lib/utils';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

type Props = {
  params: Promise<{
    contextId: string;
  }>;
  searchParams: Promise<{
    session_id?: string;
    party_id: string[] | string | undefined;
    /** Sent as soon as the chat hydrates. */
    q?: string;
    /**
     * Put into the input for the user to send themselves. Entry points that a
     * crawler can reach — the landing page's example questions — use this, so
     * following the link never triggers a generation.
     */
    prefill?: string;
    /** The general chat's anchor: a feed item or a vote. */
    feed_item?: string;
    procedure?: string;
    poll_id?: string;
    /** The question came from a feed button. */
    preset?: string;
  }>;
};

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; contextId: string }>;
  searchParams: Props['searchParams'];
}): Promise<Metadata> {
  const { locale, contextId } = await params;
  const query = await searchParams;
  const { party_id } = query;
  const resolvedLocale = resolveLocale(locale);

  // The general chat is served at /chat. Its empty page explains what it
  // answers and may be listed; every question and conversation stays out.
  if (contextId === GENERAL_CONTEXT_ID) {
    return generalChatMetadata(resolvedLocale, {
      indexable: isGeneralChatEntry(query),
    });
  }

  const t = await getTranslations({
    locale: resolvedLocale,
    namespace: 'chat.metadata',
  });

  const [context, parties] = await Promise.all([
    getContext(contextId),
    getPartiesForContext(contextId),
  ]);

  const contextName = context?.name ?? 'Chat';

  const partyId = Array.isArray(party_id)
    ? party_id.length === 1
      ? party_id[0]
      : undefined
    : party_id;

  const party = partyId
    ? parties.find((p) => p.party_id === partyId)
    : undefined;

  const title = party
    ? t('partyTitle', { party: party.name, election: contextName })
    : t('title', { election: contextName });

  const description = party
    ? t('partyDescription', { party: party.name, election: contextName })
    : t('description', { election: contextName });

  const ogImage = partyId ? await generateOgImageUrl(partyId) : undefined;

  return {
    title,
    description,
    robots: 'noindex',
    ...(ogImage && {
      openGraph: { images: [ogImage] },
    }),
  };
}

async function SessionPage({ params, searchParams }: Props) {
  const { contextId } = await params;
  const {
    party_id,
    q,
    prefill,
    session_id,
    feed_item,
    poll_id,
    procedure,
    preset,
  } = await searchParams;
  const [parties, context] = await Promise.all([
    getPartiesForContext(contextId),
    getContext(contextId),
  ]);

  if (session_id) {
    return redirectLocalized(`/${contextId}/session/${session_id}`);
  }

  let normalizedPartyIds = Array.isArray(party_id)
    ? party_id
    : party_id
      ? [party_id]
      : undefined;

  normalizedPartyIds = normalizedPartyIds?.filter((id) =>
    parties.some((p) => p.party_id === id),
  );

  const anchor =
    context?.type === 'general'
      ? chatAnchorFromParams({ feed_item, poll_id, procedure })
      : undefined;

  return (
    <ChatView
      partyIds={normalizedPartyIds}
      initialQuestion={q}
      prefilledQuestion={prefill}
      contextId={contextId}
      anchor={anchor}
      preset={anchor && q ? chatPresetFromParam(preset) : undefined}
    />
  );
}

export default SessionPage;
