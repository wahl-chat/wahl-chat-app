'use client';

import { TranslationNotice } from '@/components/locale/translation-notice';
import { useMediaViewer } from '@/components/providers/media-viewer-provider';
import StickyInput from '@/components/sticky-input';
import { LOCALE_INFO } from '@/i18n/locales';
import { Link, useRouter } from '@/i18n/navigation';
import { FEED_CHAT_ENABLED, feedChatHref } from '@/lib/daily/chat-handoff';
import { DAILY_THEME_CLASSES } from '@/lib/daily/fonts';
import { itemQuestions } from '@/lib/daily/inline-answers';
import {
  type DetailItem,
  type SectionItem,
  type VoteItem,
  itemTitle,
  openingParty,
  protocolLabel,
  sectionTopics,
} from '@/lib/daily/items';
import { scoreOf } from '@/lib/daily/opinions';
import { speakerIds } from '@/lib/daily/politicians';
import { shareItem } from '@/lib/daily/share';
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
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { ChevronLeftIcon, MessageCircleIcon, ShareIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { FOCUS_RING, MUTED_TEXT, SECTION_LABEL } from './card-styles';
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

function longDayFormat(intl: string) {
  return new Intl.DateTimeFormat(intl, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

const ICON_BUTTON = cn(
  FOCUS_RING,
  'flex size-11 items-center justify-center rounded-full hover:bg-[var(--daily-surface)]',
);

function useAskChat(item: DetailItem, preset?: ChatPreset) {
  const router = useRouter();
  return (question: string) => {
    if (question.trim()) {
      router.push(feedChatHref(item, question, preset));
    }
  };
}

/**
 * "Mehr wissen? Frag nach.": suggested questions without a precomputed
 * answer and a free input, both opening the chat with the item attached.
 * `showTarget` names the item the question goes to, for a bar whose item
 * follows the scroll position; the target stays put while the input has focus
 * or text, so a question never moves to another item mid-typing.
 */
export function AskPanel({
  item,
  withSuggestions = true,
  showTarget = false,
  className,
}: {
  item: DetailItem;
  withSuggestions?: boolean;
  showTarget?: boolean;
  className?: string;
}) {
  const t = useTranslations('feed');
  const [locked, setLocked] = useState<DetailItem | null>(null);
  const target = locked ?? item;
  const ask = useAskChat(target);
  const suggestions = withSuggestions ? itemQuestions(target).chips : [];
  return (
    <div
      className={className}
      onFocusCapture={showTarget ? () => setLocked(target) : undefined}
      onBlurCapture={
        showTarget
          ? (e) => {
              const field = e.target as HTMLInputElement;
              if (!field.value?.trim()) setLocked(null);
            }
          : undefined
      }
    >
      {suggestions.length > 0 && (
        <p className="px-4 pb-2 pt-3 text-[15px] font-semibold">
          {t('askMore')}
        </p>
      )}
      {showTarget && (
        <p
          className={cn(
            'mx-auto mb-1.5 w-fit max-w-[min(36rem,100%)] truncate rounded-full border border-[var(--daily-border)] bg-[var(--daily-surface)] px-3 py-1 text-[13px]',
            MUTED_TEXT,
          )}
        >
          {t.rich('askAbout', {
            title: itemTitle(target),
            bold: (chunks) => <span className="font-medium">{chunks}</span>,
          })}
        </p>
      )}
      <StickyInput
        isLoading={false}
        onSubmit={ask}
        quickReplies={suggestions}
        placeholder={target.kind === 'vote' ? t('askVote') : t('askDebate')}
        className="relative mx-2 pb-3 md:pb-3"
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
  if (!FEED_CHAT_ENABLED) {
    return null;
  }
  return (
    <Link
      href={feedChatHref(item, t(question), 'why')}
      className={cn(
        FOCUS_RING,
        'mt-2 inline-flex min-h-11 items-center gap-2 self-start rounded-2xl border border-[var(--daily-border)] bg-[var(--daily-surface)] px-4 py-2 text-left text-[15px] leading-snug font-semibold transition-colors hover:bg-[var(--daily-border)]',
      )}
    >
      <MessageCircleIcon className="size-4 shrink-0" aria-hidden />
      {t(question)}
    </Link>
  );
}

function SectionDetail({
  item,
  heat,
  onSpeaker,
  photos,
  askConsent,
}: {
  item: SectionItem;
  heat: number | undefined;
  onSpeaker: (speaker: DigestSpeaker, party: DigestPartyPosition) => void;
  photos: Record<string, string>;
  /** Unset where readers cannot rate; see `DailyDetailDialog`. */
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
        <DialogPrimitive.Title className="hyphens-auto break-words text-[22px] font-bold leading-snug">
          {section.headline}
        </DialogPrimitive.Title>
        {/* The card's teaser, here in full, so the detail reads on from it. */}
        {section.summary && (
          <p className="text-[17px] leading-relaxed">
            <GlossaryText text={section.summary} terms={section.terms} />
          </p>
        )}
        {points.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <h3 className={SECTION_LABEL}>{t('keyPoints')}</h3>
            <ul className="list-disc space-y-1.5 pl-5 text-[15px] leading-relaxed">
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
        <TranslationNotice kind="sources" className="text-[13px]" />
      </div>
    </>
  );
}

function VoteDetail({
  item,
  askConsent,
}: {
  item: VoteItem;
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
      <DialogPrimitive.Title className="hyphens-auto break-words text-[22px] font-bold leading-snug">
        {vote.short_title}
      </DialogPrimitive.Title>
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

type Props = {
  item: DetailItem | null;
  /** Day-relative heat of the item, see `dayHeat`. */
  heat: number | undefined;
  onClose: () => void;
  /** Back leads to the item this one was opened from. */
  backToItem?: boolean;
  /** Off in embedded deployments: they have no menu to withdraw consent from,
   * so they must not ask for it. */
  opinionsEnabled?: boolean;
};

/** On phones the media viewer and the speaker sheet are vaul Drawers, which
 * bring their own copy of Radix: this dialog does not see them as layers
 * above itself, so a tap on a Drawer's backdrop, or Escape, would close both. */
function isViewerLayer(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest('[data-vaul-overlay], [data-vaul-drawer]') !== null
  );
}

/**
 * The opened item: a little more than its card. Full screen on phones, a
 * centred column from md up.
 */
export function DailyDetailDialog({
  item,
  heat,
  onClose,
  backToItem = false,
  opinionsEnabled = true,
}: Props) {
  const t = useTranslations('feed');
  const intl = LOCALE_INFO[useLocale()].intl;
  // The speaker sheet belongs to the item it was opened from, so another
  // item never opens with it.
  const [opened, setOpened] = useState<{
    itemKey: string;
    speaker: OpenSpeaker;
  } | null>(null);
  const openSpeaker =
    opened && opened.itemKey === item?.key ? opened.speaker : null;
  const [content, setContent] = useState<HTMLDivElement | null>(null);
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

  // An outside tap or Escape closes the source viewer, the consent sheet, then
  // the speaker sheet, and only then this view.
  const viewer = useMediaViewer();
  const viewerOpen = viewer?.isOpen ?? false;
  const keepOpen = (event: Event) => {
    if (
      viewerOpen ||
      consentAnswer ||
      openSpeaker ||
      isViewerLayer(event.target)
    ) {
      event.preventDefault();
    }
  };
  // Escape reaches this handler first, and suppressing it here also stops
  // the Drawer's own, so the layer above is closed from here.
  const closeLayerAbove = (event: KeyboardEvent) => {
    if (viewerOpen) {
      event.preventDefault();
      viewer?.close();
    } else if (consentAnswer) {
      event.preventDefault();
      answerConsent(false);
    } else if (openSpeaker) {
      event.preventDefault();
      setOpened(null);
    }
  };
  // Where each item was scrolled to, so going back to one resumes there.
  const scrolled = useRef(new Map<string, number>());
  const body = useRef<HTMLDivElement | null>(null);
  const shownKey = useRef<string | null>(null);
  const key = item?.key ?? null;
  useEffect(() => {
    const previous = shownKey.current;
    shownKey.current = key;
    if (key === null) {
      scrolled.current.clear();
      return;
    }
    const node = body.current;
    if (!node || previous === null || previous === key) {
      return;
    }
    node.scrollTop = scrolled.current.get(key) ?? 0;
    // Another item in the open dialog: screen readers hear its title.
    const title = node.querySelector<HTMLElement>('h2');
    title?.setAttribute('tabindex', '-1');
    title?.focus({ preventScroll: true });
  }, [key]);
  const context = item
    ? `${item.kind === 'vote' ? t('vote') : t('plenarySitting')} · ${longDayFormat(intl).format(new Date(`${item.digest.date}T00:00:00Z`))}`
    : '';

  return (
    <DialogPrimitive.Root
      open={item !== null}
      onOpenChange={(open) => {
        if (!open) {
          // A question left open is a „Nein", or it would reopen with the
          // next item.
          answerConsent(false);
          onClose();
        }
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <DialogPrimitive.Content
          ref={setContent}
          onPointerDownOutside={keepOpen}
          onInteractOutside={keepOpen}
          onEscapeKeyDown={closeLayerAbove}
          className={cn(
            DAILY_THEME_CLASSES,
            // Centred from md up by margins, not translate(-50%): a half-pixel
            // offset blurs the video's native controls in Safari.
            'fixed inset-0 z-50 flex flex-col bg-[var(--daily-canvas)] focus:outline-none md:m-auto md:h-[90dvh] md:w-full md:max-w-screen-sm md:overflow-hidden md:rounded-xl md:border md:border-[var(--daily-border)] md:dark:border-zinc-600',
          )}
        >
          {item && (
            <>
              <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--daily-border)] px-2 py-1.5">
                <DialogPrimitive.Close
                  aria-label={backToItem ? t('back') : t('backToFeed')}
                  className={ICON_BUTTON}
                >
                  <ChevronLeftIcon className="size-6" />
                </DialogPrimitive.Close>
                <DialogPrimitive.Description
                  className={cn('truncate text-[15px]', MUTED_TEXT)}
                >
                  {context}
                </DialogPrimitive.Description>
                <button
                  type="button"
                  aria-label={t('share')}
                  onClick={() => shareItem(item, t('linkCopied'))}
                  className={ICON_BUTTON}
                >
                  <ShareIcon className="size-5" />
                </button>
              </header>
              <div
                key={item.key}
                ref={body}
                onScroll={(event) =>
                  scrolled.current.set(item.key, event.currentTarget.scrollTop)
                }
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-6"
              >
                {/* Keyed by item, so opinions never carry over to the next. */}
                {item.kind === 'vote' ? (
                  <VoteDetail
                    key={item.key}
                    item={item}
                    askConsent={opinionsEnabled ? askConsent : undefined}
                  />
                ) : (
                  <SectionDetail
                    key={item.key}
                    item={item}
                    heat={heat}
                    photos={photos}
                    askConsent={opinionsEnabled ? askConsent : undefined}
                    onSpeaker={(speaker, party) =>
                      setOpened({
                        itemKey: item.key,
                        speaker: { speaker, party },
                      })
                    }
                  />
                )}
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
              </div>
              {FEED_CHAT_ENABLED && (
                <AskPanel
                  item={item}
                  className="shrink-0 border-t border-[var(--daily-border)]"
                />
              )}
              {/* Inside this view's React tree, so a tap in the sheet is
                  not an outside tap that would close the view, and portaled
                  into its content, so this view's scroll lock lets the sheet
                  scroll. */}
              <PoliticianSheet
                open={openSpeaker}
                photos={photos}
                container={content}
                onClose={() => setOpened(null)}
              />
              <OpinionConsentSheet
                open={consentAnswer !== null}
                container={content}
                onAnswer={answerConsent}
              />
            </>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
