'use client';

import { TranslationNotice } from '@/components/locale/translation-notice';
import StickyInput from '@/components/sticky-input';
import { LOCALE_INFO } from '@/i18n/locales';
import { FEED_CHAT_ENABLED } from '@/lib/daily/chat-handoff';
import { itemQuestions } from '@/lib/daily/inline-answers';
import {
  type DetailItem,
  type SectionItem,
  type VoteItem,
  openingParty,
  protocolLabel,
  sectionTopics,
  videoSourceUrl,
} from '@/lib/daily/items';
import { scoreOf } from '@/lib/daily/opinions';
import { speakerIds } from '@/lib/daily/politicians';
import { numberedSources } from '@/lib/daily/sources';
import {
  type AskConsent,
  useFeedOpinions,
} from '@/lib/daily/use-feed-opinions';
import type { ChatPreset } from '@/lib/firebase/firebase.types';
import type {
  DigestPartyPosition,
  DigestSpeaker,
} from '@/lib/firebase/firebase.types';
import { cn } from '@/lib/utils';
import { MessageCircleIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import {
  type ComponentType,
  type ReactNode,
  useCallback,
  useId,
  useState,
} from 'react';
import { FOCUS_RING, MUTED_TEXT, SECTION_LABEL } from './card-styles';
import { DetailSkeleton } from './day-skeleton';
import { ItemChatSlot, ItemChatSlotSpace, useFeedChat } from './feed-chat';
import { GlossaryText } from './glossary-text';
import { Hemicycle, PartyVoteBreakdown, SeatLegend } from './hemicycle';
import { InlineAnswers } from './inline-answers';
import { OpinionConsentSheet } from './opinion-consent-sheet';
import { OutcomeBadge } from './outcome-badge';
import { PartyPositions, orderedPositions } from './party-positions';
import { HeatInfo } from './plenary-card';
import {
  type OpenSpeaker,
  PoliticianSheet,
  useSpeakerPhotos,
} from './politician-sheet';
import { PositionRating } from './position-rating';
import { ProcedureSection } from './procedure-section';
import { SourcePills } from './source-pills';
import { SectionMediaFrame, sectionMedia } from './speech-videos';
import { TopicMeta } from './topic-chip';
import { VoteOpinion } from './vote-opinion';
import { PartyVoteTable, SourceLink } from './vote-panels';

/**
 * The element that carries the item's headline: the dialog's accessible
 * title in the feed, the page's one h1 on the item's own page.
 */
export type ItemTitle = ComponentType<{
  className?: string;
  children: ReactNode;
}>;

const TITLE_TEXT =
  'hyphens-auto break-words text-[22px] font-bold leading-snug';

function longDayFormat(intl: string) {
  return new Intl.DateTimeFormat(intl, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** "Plenarsitzung · 27. November 2026": what the item is, and when. */
export function useItemContext(item: DetailItem | null): string {
  const t = useTranslations('feed');
  const intl = LOCALE_INFO[useLocale()].intl;
  if (!item) {
    return '';
  }
  return `${item.kind === 'vote' ? t('vote') : t('plenarySitting')} · ${longDayFormat(intl).format(new Date(`${item.digest.date}T00:00:00Z`))}`;
}

function useAskChat(item: DetailItem, preset?: ChatPreset) {
  const { ask } = useFeedChat();
  return (question: string) => {
    if (question.trim()) {
      ask({ question, item, preset });
    }
  };
}

/**
 * "Mehr wissen? Frag nach.": suggested questions without a precomputed
 * answer and a free input, both opening the chat with the item attached.
 * Above them the way back into a chat about this item.
 */
export function AskPanel({
  item,
  className,
}: {
  item: DetailItem;
  className?: string;
}) {
  const t = useTranslations('feed');
  const ask = useAskChat(item);
  const suggestions = itemQuestions(item).chips;
  return (
    <div className={cn('relative', className)}>
      <ItemChatSlot item={item} />
      {suggestions.length > 0 && (
        <p className="px-4 pb-2 pt-3 text-[15px] font-semibold">
          {t('askMore')}
        </p>
      )}
      <StickyInput
        isLoading={false}
        clearOnSubmit
        onSubmit={ask}
        quickReplies={suggestions}
        placeholder={item.kind === 'vote' ? t('askVote') : t('askDebate')}
        className="relative mx-2 pb-[max(12px,env(safe-area-inset-bottom))] md:pb-3"
      />
    </div>
  );
}

function ItemAnswers({ item }: { item: DetailItem }) {
  const ask = useAskChat(item, 'ask');
  return (
    <InlineAnswers
      answers={itemQuestions(item).answers}
      onAsk={FEED_CHAT_ENABLED ? ask : undefined}
    />
  );
}

// The question a vote or debate raises most, one tap from the answer.
function WhyLink({
  item,
  question,
}: {
  item: DetailItem;
  question: 'whyVoted' | 'whyArgued';
}) {
  const t = useTranslations('feed');
  const ask = useAskChat(item, 'why');
  if (!FEED_CHAT_ENABLED) {
    return null;
  }
  return (
    <button
      type="button"
      onClick={() => ask(t(question))}
      className={cn(
        FOCUS_RING,
        'mt-2 flex min-h-11 w-full items-center gap-2 rounded-2xl border border-[var(--daily-border)] bg-[var(--daily-surface)] px-4 py-2 text-start text-[15px] leading-snug font-semibold transition-colors hover:bg-[var(--daily-border)]',
      )}
    >
      <MessageCircleIcon className="size-4 shrink-0" aria-hidden />
      {t(question)}
    </button>
  );
}

function SectionDetail({
  item,
  heat,
  Title,
  onSpeaker,
  photos,
  askConsent,
}: {
  item: SectionItem;
  heat: number | undefined;
  Title: ItemTitle;
  onSpeaker: (speaker: DigestSpeaker, party: DigestPartyPosition) => void;
  photos: Record<string, string>;
  /** Unset where readers cannot rate; see `ItemDetail`. */
  askConsent: AskConsent | undefined;
}) {
  const t = useTranslations('feed');
  const { section, digest } = item;
  // Local previews have no stored item to attach opinions to.
  const rateable = Boolean(section.item_id) && askConsent !== undefined;
  const opinions = useFeedOpinions(
    rateable ? section.item_id : undefined,
    askConsent,
  );
  const hasSpeakers = section.positions?.some((p) => p.speakers.length > 0);
  const media = sectionMedia(section, (speaker, time) =>
    t('startsAt', { speaker, time }),
  );
  const protocol = digest.session?.protocols[0];
  const videoSource = videoSourceUrl(section, digest);
  const points = section.key_points ?? [];
  const openedBy = openingParty(section);
  const sources = numberedSources(
    section,
    orderedPositions(section.positions ?? [], openedBy).map((p) => p.party_id),
  );
  return (
    <>
      {media && (
        <SectionMediaFrame key={media.src} media={media} autoPlayMuted />
      )}
      <div className="flex flex-col gap-4 px-4 pt-4">
        <TopicMeta
          topics={sectionTopics(section)}
          trailing={heat ? <HeatInfo heat={heat} /> : null}
        />
        <Title className={TITLE_TEXT}>{section.headline}</Title>
        {/* The card's teaser, here in full, so the detail reads on from it. */}
        {section.summary && (
          <p className="text-[17px] leading-relaxed">
            <GlossaryText text={section.summary} terms={section.terms} />
          </p>
        )}
        {points.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <h3 className={SECTION_LABEL}>{t('keyPoints')}</h3>
            <ul className="list-disc space-y-1.5 ps-5 text-[15px] leading-relaxed">
              {points.map((point, i) => (
                <li key={`${i}-${point}`}>
                  <GlossaryText text={point} terms={section.terms} />
                  <SourcePills
                    numbers={sources.keyPoint(i)}
                    sources={sources}
                  />
                </li>
              ))}
            </ul>
          </section>
        )}
        {section.positions && section.positions.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className={SECTION_LABEL}>{t('whoSaysWhat')}</h3>
              {!rateable && hasSpeakers && (
                <span className={cn('text-[13px] md:hidden', MUTED_TEXT)}>
                  {t('tapPerson')}
                </span>
              )}
            </div>
            <PartyPositions
              positions={section.positions}
              terms={section.terms}
              openedBy={openedBy}
              sources={sources}
              onSpeaker={onSpeaker}
              speakerPhotos={photos}
              renderRating={
                rateable
                  ? (position) => (
                      <PositionRating
                        partyName={position.party_name}
                        choice={opinions.opinion.positions[position.party_id]}
                        score={
                          opinions.counts &&
                          scoreOf(opinions.counts, position.party_id)
                        }
                        onChoose={(value) =>
                          opinions.choose(
                            { kind: 'position', partyId: position.party_id },
                            value,
                          )
                        }
                      />
                    )
                  : undefined
              }
            />
            {rateable && hasSpeakers && (
              <p className={cn('text-[13px] md:hidden', MUTED_TEXT)}>
                {t('tapPerson')}
              </p>
            )}
            <WhyLink item={item} question="whyArgued" />
          </section>
        )}
        {(protocol || videoSource) && (
          <div className="flex flex-col items-start">
            {protocol &&
              (protocol.pdf_url ? (
                <SourceLink href={protocol.pdf_url}>
                  {t('source', { id: protocolLabel(digest) ?? '' })}
                </SourceLink>
              ) : (
                <p className={cn('text-[15px]', MUTED_TEXT)}>
                  {t('source', { id: protocolLabel(digest) ?? '' })}
                </p>
              ))}
            {videoSource && (
              <SourceLink href={videoSource}>{t('videoSource')}</SourceLink>
            )}
          </div>
        )}
        <TranslationNotice kind="sources" className="text-[13px]" />
      </div>
    </>
  );
}

function VoteDetail({
  item,
  Title,
  askConsent,
}: {
  item: VoteItem;
  Title: ItemTitle;
  askConsent: AskConsent | undefined;
}) {
  const t = useTranslations('feed');
  const { vote, digest } = item;
  const rateable = Boolean(vote.item_id) && askConsent !== undefined;
  const opinions = useFeedOpinions(
    rateable ? vote.item_id : undefined,
    askConsent,
  );
  const protocol = protocolLabel(digest);
  const about = vote.summary ?? vote.description;
  // One Fraktion at a time, picked in the chart or the list; picking it again
  // closes it.
  const [selected, setSelected] = useState<string | null>(null);
  const select = (partyId: string) =>
    setSelected((current) => (current === partyId ? null : partyId));
  const selectedParty = vote.parties.find((p) => p.party_id === selected);
  const breakdownId = useId();
  return (
    <div className="flex flex-col gap-4 px-4 pt-4">
      <div className="flex items-center justify-between gap-3">
        <TopicMeta
          topics={vote.topics}
          suffix={protocol ? t('protocol', { id: protocol }) : null}
        />
        <OutcomeBadge outcome={vote.outcome} />
      </div>
      <Title className={TITLE_TEXT}>{vote.short_title}</Title>
      <Hemicycle
        parties={vote.parties}
        selected={selected}
        onSelect={select}
        className="mx-auto max-w-md"
      />
      <SeatLegend parties={vote.parties} />
      {selectedParty && (
        <PartyVoteBreakdown party={selectedParty} id={breakdownId} />
      )}
      {about && (
        <section className="rounded-xl bg-[var(--daily-surface)] p-4">
          <h3 className={SECTION_LABEL}>{t('whatAbout')}</h3>
          <p className="mt-1 text-[15px] leading-relaxed">
            <GlossaryText text={about} terms={vote.terms} />
          </p>
        </section>
      )}
      {rateable && <VoteOpinion opinions={opinions} />}
      <section className="flex flex-col gap-1">
        <h3 className={SECTION_LABEL}>{t('howGroupsVoted')}</h3>
        <PartyVoteTable
          vote={vote}
          selected={selected}
          onSelect={select}
          breakdownId={breakdownId}
        />
        <WhyLink item={item} question="whyVoted" />
      </section>
      <p className={cn('text-[13px]', MUTED_TEXT)}>
        {t('originalTitle', { title: vote.title })}
      </p>
      {vote.citation_url && (
        <SourceLink href={vote.citation_url}>{t('voteOnAw')}</SourceLink>
      )}
      <TranslationNotice kind="sources" className="text-[13px]" />
    </div>
  );
}

/**
 * What the item's view keeps beside its content: the open speaker sheet, the
 * consent question in flight, and the speakers' photos.
 */
export function useItemOverlays(item: DetailItem | null) {
  // The speaker sheet belongs to the item it was opened from, so another
  // item never opens with it.
  const [opened, setOpened] = useState<{
    itemKey: string;
    speaker: OpenSpeaker;
  } | null>(null);
  const openSpeaker =
    opened && opened.itemKey === item?.key ? opened.speaker : null;
  // The open consent sheet, by the answer it is waiting for.
  const [consentAnswer, setConsentAnswer] = useState<
    ((accepted: boolean) => void) | null
  >(null);
  const askConsent = useCallback<AskConsent>(
    () =>
      new Promise((resolve) => {
        setConsentAnswer(() => resolve);
      }),
    [],
  );
  const answerConsent = (accepted: boolean) => {
    consentAnswer?.(accepted);
    setConsentAnswer(null);
  };
  const photos = useSpeakerPhotos(
    item && item.kind !== 'vote'
      ? speakerIds(item.section.positions ?? [])
      : [],
  );
  return {
    openSpeaker,
    showSpeaker: (
      itemKey: string,
      speaker: DigestSpeaker,
      party: DigestPartyPosition,
    ) => setOpened({ itemKey, speaker: { speaker, party } }),
    closeSpeaker: () => setOpened(null),
    consentOpen: consentAnswer !== null,
    askConsent,
    answerConsent,
    photos,
  };
}

export type ItemOverlays = ReturnType<typeof useItemOverlays>;

/** The speaker sheet and the consent sheet, portaled into `container`, or
 * into the document without one. */
export function ItemOverlaySheets({
  overlays,
  container,
}: {
  overlays: ItemOverlays;
  container?: HTMLElement | null;
}) {
  return (
    <>
      <PoliticianSheet
        open={overlays.openSpeaker}
        photos={overlays.photos}
        container={container}
        onClose={overlays.closeSpeaker}
      />
      <OpinionConsentSheet
        open={overlays.consentOpen}
        container={container}
        onAnswer={overlays.answerConsent}
      />
    </>
  );
}

/**
 * The opened item's content, shared by the feed's dialog and the item's own
 * page: media, headline, positions or the vote, its procedure, the answered
 * questions.
 */
export function ItemDetail({
  item,
  heat,
  Title,
  overlays,
  opinionsEnabled,
  pending,
}: {
  item: DetailItem;
  /** Day-relative heat of the item, see `dayHeat`. */
  heat: number | undefined;
  Title: ItemTitle;
  overlays: ItemOverlays;
  /** Off in embedded deployments: they have no menu to withdraw consent from,
   * so they must not ask for it. */
  opinionsEnabled: boolean;
  /** Set while `item` is the card's part only and the rest is loading. */
  pending?: { failed: boolean; onRetry: () => void };
}) {
  const askConsent = opinionsEnabled ? overlays.askConsent : undefined;
  return (
    <>
      {/* Keyed by item, so opinions never carry over to the next. */}
      {item.kind === 'vote' ? (
        <VoteDetail
          key={item.key}
          item={item}
          Title={Title}
          askConsent={askConsent}
        />
      ) : (
        <SectionDetail
          key={item.key}
          item={item}
          heat={heat}
          Title={Title}
          photos={overlays.photos}
          askConsent={askConsent}
          onSpeaker={(speaker, party) =>
            overlays.showSpeaker(item.key, speaker, party)
          }
        />
      )}
      {pending ? (
        <DetailSkeleton failed={pending.failed} onRetry={pending.onRetry} />
      ) : (
        <>
          <ProcedureSection
            day={item.digest.date}
            kind={item.kind === 'vote' ? 'vote' : 'debate'}
            itemId={item.key}
            voteTitle={item.kind === 'vote' ? item.vote.title : undefined}
            procedures={
              item.kind === 'vote'
                ? item.vote.procedures
                : item.section.procedures
            }
          />
          <ItemAnswers item={item} />
        </>
      )}
      {FEED_CHAT_ENABLED && <ItemChatSlotSpace item={item} />}
    </>
  );
}
