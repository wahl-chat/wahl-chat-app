import type { Topic } from '@/components/topics/topics.data';
import type {
  StudyAssignmentSource,
  StudyCohort,
  StudyConsentAnswer,
  StudyConsentStage,
  StudyDeclineReason,
  StudyParticipation,
} from '@/lib/pledge-study/types';
import type { ProlificMetadata } from '@/lib/prolific-study/prolific-metadata';
import type { GroupedMessage } from '@/lib/stores/chat-store.types';
import type { WahlSwiperResultHistory } from '@/lib/wahl-swiper/wahl-swiper.types';
import type { Timestamp } from 'firebase/firestore';

/** What a general chat is about: a feed item or a vote. Sent with every
 * turn, so the backend resolves it again for follow-ups. */
export type ChatAnchor =
  | { feed_item_id: string }
  | { poll_id: number }
  | { vorgang_id: string };

/** A question from a feed button rather than typed: "why" asks each
 * Fraktion's reasons. The backend caches these answers. */
export type ChatPreset = 'ask' | 'why';

export type ChatSession = {
  id: string;
  user_id: string;
  /** PledgeTracker study: cohort stamp for joining chat data to the study. */
  study_cohort?: StudyCohort;
  is_pledge_study?: boolean;
  party_id?: string;
  is_public?: boolean;
  title?: string;
  created_at?: Date;
  updated_at?: Date;
  party_ids?: string[];
  sharing_snapshot?: {
    id: string;
    messages_length_at_sharing: number;
  };
  tenant_id?: string;
  context_id?: string;
  visit_id?: string;
  anchor?: ChatAnchor;
};

export type PageVisit = {
  id: string;
  user_id: string;
  started_at: Date;
  last_seen_at: Date;
  visible_ms: number;
  landing_path?: string;
  last_path?: string;
  context_id?: string;
  tenant_id?: string;
  chat_session_ids?: string[];
  embedded?: boolean;
};

export type Context = {
  context_id: string;
  name: string;
  icon_url: string;
  type: 'election' | 'general';
  // Stored as a Firestore timestamp and mapped through firestoreTimestampToDate()
  // in firebase-server.ts, so this is a Date once it reaches any consumer.
  date: Date | null;
  location_name: string;
  is_active: boolean;
  supports_swiper: boolean;
  supports_voting_behavior: boolean;
};

export type ShareableChatSessionSnapshot = {
  id: string;
  session_id: string;
  title: string;
  shared_by: string;
  party_ids: string[];
  messages: GroupedMessage[];
  shared_at: Date;
  context_id?: string;
};

export type ProposedQuestion = {
  id: string;
  content: string;
  topic: string;
  location: 'banner' | 'chat' | 'home';
  partyId: string;
};

export type SourceDocument = {
  id: string;
  storage_url: string;
  name: string;
  publish_date?: Date;
  party_id: string;
};

export type Tenant = {
  id: string;
  name: string;
};

export type ExampleQuestionShareableChatSession = {
  id: string;
  question: string;
  topic: Topic;
};

export type LlmSystemStatus = {
  is_at_rate_limit: boolean;
};

/** Kill switch for the PledgeTracker study (system_status/pledge_study). */
export type StudyStatus = {
  enabled: boolean;
};

/** One interaction-log entry on a study participant (timestamped by client). */
export type StudyParticipantEvent = {
  type: string;
  trigger?: string;
  at: Timestamp;
};

/**
 * study_participants/{uid} — consent-gated per-participant record for the
 * PledgeTracker study. Counts and firsts are DERIVED from `events` at
 * analysis time (min/count per type), so the doc stays append-mostly.
 */
export type StudyParticipant = {
  consent_answer: StudyConsentAnswer;
  consent_at: Timestamp;
  /**
   * Which of the two consent screens the answer came from. Acceptances are
   * always 'consent'; declines split into "refused the short ask" and "read
   * the Einverständniserklärung, then refused", which is the whole point of
   * recording it. Absent means a pre-2026-09-17 record, written when both
   * screens shared one undifferentiated decline.
   */
  consent_stage?: StudyConsentStage;
  /** Only on declines: a "Nein" button ('explicit') vs a dismissal. */
  decline_reason?: StudyDeclineReason;
  /** Derived from consent_answer; stored so queries need not infer it. */
  participation?: StudyParticipation;
  /**
   * Set for BOTH answers: a decline is still assigned an arm, so the
   * comparison is not limited to the few who consent. Absent only on rows
   * written before 2026-09-18, when declines carried no arm.
   */
  cohort?: StudyCohort;
  /**
   * 'override' marks a row whose arm was forced by a ?sg= link. EXCLUDE these
   * from analysis: they are testers, not participants, and counting them would
   * skew the 50:50 split. Absent means 'hash'.
   */
  assignment_source?: StudyAssignmentSource;
  /** Which ?sg= variant forced this row, when assignment_source is 'override'. */
  override_variant?: string;
  override_at?: Timestamp;
  /** Election context the consent was answered in — set on accept AND decline. */
  context_id?: string;
  /**
   * Parties selected when the consent was answered, sorted. Recorded for both
   * answers so refusal can be modelled against party choice (the hypothesis:
   * users who came to chat with one specific party opt in less often). `[]`
   * means no party was selected yet; absent means a pre-2026-09 record.
   */
  party_ids?: string[];
  questionnaire_clicked_at?: Timestamp;
  events?: StudyParticipantEvent[];
};

export type FirebaseWahlSwiperResult = {
  id: string;
  user_id: string;
  created_at: Date;
  history: WahlSwiperResultHistory;
  is_prolific_study?: boolean;
  prolific_metadata?: ProlificMetadata;
};

/** The feed's view of one parliament's sitting day. Built on the client from
 * `FeedEdition` + `FeedItem`s (see `lib/daily/editions.ts`) in the reader's
 * language, or read as-is from a local preview file. */
export type DigestParliamentId = 'bundestag' | 'landtag_st' | 'landtag_bw';

export type DigestVoteParty = {
  party_id: string;
  name: string;
  color: string;
  /** The logo it is shown with, set on the web (`lib/daily/party-logos.ts`);
   * absent means `party_id`'s own. */
  logo_id?: string;
  yes: number;
  no: number;
  abstain: number;
  no_show: number;
};

export type DigestVote = {
  poll_id: number;
  title: string;
  short_title: string;
  summary: string | null;
  /** The source's own account of the motion; absent on older digests. */
  description?: string | null;
  topics: string[];
  outcome: 'angenommen' | 'abgelehnt' | null;
  citation_url: string | null;
  parties: DigestVoteParty[];
  /** Absent on digests built before the feed's chat handoff. */
  suggested_questions?: string[];
  suggested_answers?: (SuggestedAnswer | null)[];
  /** The `FeedItem` it came from; absent on local previews. */
  item_id?: string;
  /** The Drucksachen the poll was about, `"21/6130"`; absent until known. */
  drucksachen?: string[];
  /** Expert terms in the summary. */
  terms?: TermRef[];
  /** Bundestag procedures the item is about; absent until linked. */
  procedures?: ProcedureSummary[];
};

export type DigestCitation = {
  title: string;
  url: string;
  /** Set on speech citations; absent on older digests. */
  speaker?: string | null;
  party_id?: string | null;
  party_name?: string | null;
  color?: string | null;
  /** The speech's own video file, when one exists. */
  video_url?: string | null;
};

export type DigestSpeaker = {
  name: string;
  /** The speech in the Plenarprotokoll PDF, at its page when known. */
  url: string | null;
  /** The speech's own video, and a link to it; absent on older digests. */
  video_url?: string | null;
  video_link?: string | null;
  /** The speaker's ID in the MdB-Stammdaten, keying `politicians`; absent
   * when the protocol did not identify them. */
  mdb_id?: string | null;
  /** Length of the speech's video in seconds. */
  duration?: number | null;
  /** The office a member of the government spoke in, as the protocol names
   * it; absent for members of a Fraktion. */
  role?: string | null;
};

/** The passage of a speech a bullet or position draws on. The model names
 * the speech; the moment and sentence in it are matched by the builder. */
export type SpeechSource = {
  speaker: string;
  /** The speaker's own party (CSU, not the Union). */
  party_id: string;
  party_name: string;
  /** The speech's own video file, and the second the passage starts at. */
  video_url: string | null;
  start: number | null;
  /** The Plenarprotokoll, its PDF page, and the sentence to highlight. */
  pdf_url: string | null;
  page: number | null;
  snippet: string | null;
};

export type DigestPartyPosition = {
  party_id: string;
  party_name: string;
  color: string;
  /** The logo it is shown with, set on the web (`lib/daily/party-logos.ts`);
   * absent means `party_id`'s own. */
  logo_id?: string;
  speakers: DigestSpeaker[];
  /** Null when no position could be written and checked against the
   * speeches; the Fraktion is still listed, with its speakers. */
  position: string | null;
  /** Where `position` comes from; absent on older items. */
  sources?: SpeechSource[];
};

export type DigestAudioSummary = {
  title: string;
  url: string;
  /** Lets the player show the length before the file's metadata loads. */
  duration_seconds?: number | null;
};

export type DigestQuote = {
  text: string;
  speaker: string;
  party_id: string;
  party_name: string;
};

/** The subtitle files of a card's speech; see `CardSubtitles` in the
 * backend's `feed/models.py`. */
export type CardSubtitles = {
  /** Seconds added to every Bundestag cue; null until one was measured. */
  shift: number | null;
  /** Locale to a path under `public/feed/subtitles/` in the env bucket. A
   * locale without a file has no subtitles. */
  tracks: Partial<Record<string, string>>;
  source_hash: string | null;
  attempts: number;
};

/** The speech a debate card plays. The poster is cut at `start` and the
 * player opens at `start`, so play continues from the frame the poster shows;
 * see `CardVideo` in the backend's `feed/models.py`. */
export type CardVideo = {
  /** The bare file, without a media fragment. */
  video_url: string;
  start: number;
  /** Absent until the feed job has cut one. */
  poster_url: string | null;
  speaker: string | null;
  party_name: string | null;
  /** Absent or null until the subtitle step has looked at the speech. */
  subtitles?: CardSubtitles | null;
};

export type DigestSessionSection = {
  /** The primary topic; `topics` holds it plus an optional second one. */
  topic: string;
  /** Absent on local previews and digests built with one topic only. */
  topics?: string[];
  headline: string;
  summary: string;
  /** One entry per Fraktion that spoke; absent on local previews. */
  positions?: DigestPartyPosition[];
  agenda_items: string[];
  citations: DigestCitation[];
  video_url: string | null;
  /** Absent on local previews and on items no feed run has given one yet. */
  card_video?: CardVideo | null;
  /** A spoken summary of the section; the digest builder does not write one. */
  audio?: DigestAudioSummary | null;
  /** Fields below are absent on older digests. Exactly three bullets. */
  key_points?: string[];
  /** Where each of `key_points` comes from, by index; absent on older items. */
  key_point_sources?: SpeechSource[][];
  /** Estimated from the speeches' word count. */
  debate_minutes?: number | null;
  opening_quote?: DigestQuote | null;
  /** Fraktion of the debate's first speaker. */
  opened_by?: string | null;
  suggested_questions?: string[];
  suggested_answers?: (SuggestedAnswer | null)[];
  /** The `FeedItem` it came from; absent on local previews. */
  item_id?: string;
  /** The Drucksachen its agenda item deals with; absent until known. */
  drucksachen?: string[];
  /** Bundestag procedures the item is about; absent until linked. */
  procedures?: ProcedureSummary[];
  /** Conflict reactions during the debate; absent until counted. */
  interjections?: number | null;
  /** Expert terms in the summary, bullets and positions. */
  terms?: TermRef[];
  /** The debate's page on openparliament.tv; absent until looked up. */
  video_source_url?: string | null;
};

export type DigestSession = {
  protocols: { protocol_id: string; pdf_url: string | null }[];
  sections: DigestSessionSection[];
};

export type DailyDigest = {
  id: string;
  parliament: DigestParliamentId;
  parliament_name: string;
  region: string;
  /** ISO day, `YYYY-MM-DD`. */
  date: string;
  votes: DigestVote[];
  session: DigestSession | null;
};

// Firestore `feed_editions/{edition_id}` and `feed_items/{item_id}`, written
// by the feed builder (`ingestion/src/ingestion/feed/models.py`). One item per
// agenda item of a sitting (debate) or per poll (vote).

export type FeedLocale = 'de' | 'en';

export type LocalizedPosition = { party_id: string; text: string };

/** An expert term in an item's text, as the text writes it. */
export type TermRef = { term_id: string; surface: string };

export type GlossarySource = { url: string; title: string };

/** Firestore `glossary/{term_id}`, as the web reads it: verified entries
 * with a source only, written by the feed job or by hand. */
export type GlossaryEntry = {
  term_id: string;
  /** The base form: "Aktuelle Stunde". */
  term: string;
  definition: string;
  /** Every form the texts have used, each checked to be this term; offices
   * are matched against them. */
  forms: string[];
  /** The official pages the definition was checked against; the first is
   * linked. */
  sources: GlossarySource[];
  /** The term and its definition in other languages, translated from the
   * verified German; absent until the feed job has translated it. */
  translations?: Partial<
    Record<Exclude<FeedLocale, 'de'>, { term: string; definition: string }>
  >;
};

/** A German text as stored, and its translation. */
export type TranslatedText = { source: string; text: string };
/** A source of a precomputed answer, with the chat's source fields. */
export type AnswerSource = {
  source: string;
  url?: string | null;
  page?: number | null;
  source_type?:
    | 'party_manifesto'
    | 'vote_record'
    | 'parliamentary_speech'
    | null;
  party_id?: string | null;
  snippet?: string | null;
  video_url?: string | null;
  pdf_url?: string | null;
  document_publish_date?: string | null;
};

/** The answer to `suggested_questions[i]`; `[n]` cites `sources[n - 1]`. */
export type SuggestedAnswer = { text: string; sources: AnswerSource[] };

export type LocalizedContent = {
  headline: string;
  teaser: string | null;
  key_points: string[];
  positions: LocalizedPosition[];
  suggested_questions: string[];
  /** Aligned with `suggested_questions` by index, `null` for a question
   * without an answer; absent or empty when none has one. */
  suggested_answers?: (SuggestedAnswer | null)[];
  /** Other locales only: the verbatim German quote stays in `debate`. */
  quote_translation: string | null;
  origin: 'generated' | 'translated';
  /** Expert terms the glossary explains, as this locale's text writes
   * them; absent until the feed job has looked. */
  terms?: TermRef[];
  /** Other locales only: the speakers' offices (`DigestSpeaker.role`, which
   * stays German in `debate`), translated. */
  speaker_roles?: TranslatedText[];
};

export type DebateFacts = {
  protocols: { protocol_id: string; pdf_url: string | null }[];
  /** The official agenda label. */
  agenda_item: string;
  citations: DigestCitation[];
  /** Every Fraktion that spoke, from the source. A locale's `positions` has
   * an entry only for those whose position was written and checked. */
  parties: {
    party_id: string;
    party_name: string;
    color: string;
    speakers: DigestSpeaker[];
    /** Where the position comes from; absent on older items. */
    position_sources?: SpeechSource[];
  }[];
  video_url: string | null;
  debate_minutes: number | null;
  opened_by: string | null;
  opening_quote: DigestQuote | null;
  /** See `DebateFacts` in the backend's `feed/models.py`. */
  drucksachen?: string[] | null;
  interjections?: number | null;
  key_point_sources?: { sources: SpeechSource[] }[];
  card_video?: CardVideo | null;
  /** The corpus ids of the debate's speeches; absent before feed v7. */
  speech_ids?: string[];
  /** The debate's page on openparliament.tv; absent until looked up. */
  video_source_url?: string | null;
};

export type VoteFacts = {
  poll_id: number;
  official_title: string;
  outcome: 'angenommen' | 'abgelehnt' | null;
  citation_url: string | null;
  description: string | null;
  parties: DigestVoteParty[];
  /** The Drucksachen the poll was about; null or absent until looked up. */
  drucksachen?: string[] | null;
};

export type FeedItem = {
  id: string;
  kind: 'debate' | 'vote';
  edition_id: string;
  parliament: DigestParliamentId;
  parliament_name: string;
  region: string;
  /** ISO day, `YYYY-MM-DD`. */
  date: string;
  rank: number;
  topics: string[];
  status: 'published' | 'retracted';
  debate: DebateFacts | null;
  vote: VoteFacts | null;
  /** German always; other locales once translated. */
  content: { de: LocalizedContent } & Partial<
    Record<FeedLocale, LocalizedContent>
  >;
  /** Bundestag procedures (DIP Vorgänge) the item is about; absent on items
   * no procedures run has reached yet. */
  procedure_ids?: string[];
  procedures?: ProcedureSummary[];
};

/** Where a procedure stands, as feed items carry it
 * (`wahlchat_common.procedures.ProcedureSummary`). */
export type ProcedureSummary = {
  vorgang_id: string;
  titel: string;
  vorgangstyp: string;
  kind:
    | 'legislation'
    | 'motion'
    | 'debate'
    | 'questions'
    | 'report'
    | 'procedural';
  beratungsstand: string | null;
  /** Who tabled it; absent until the next procedures run writes it. */
  initiative?: string[];
  latest_stage: string | null;
  /** ISO day, `YYYY-MM-DD`. */
  latest_stage_on: string | null;
  stage_changed_on: string | null;
  milestones: ProcedureMilestone[];
  dip_url: string;
  /** Model translations of the German prose, per locale; absent until the
   * feed job has translated this procedure. */
  translations?: Partial<
    Record<Exclude<FeedLocale, 'de'>, ProcedureTranslation>
  >;
};

/** One locale's translation of a procedure's prose
 * (`wahlchat_common.procedures.ProcedureTexts`). */
export type ProcedureTranslation = {
  titel: string;
  /** Step summaries, keyed by `ProcedureMilestone.document_number`. */
  summaries: Record<string, string>;
};

/** What a chamber decided at a stage (`wahlchat_common.procedures.StageDecision`). */
export type StageDecision = {
  /** e.g. "Annahme in Ausschussfassung". */
  tenor: string;
  /** e.g. "Namentliche Abstimmung"; null for a show of hands. */
  vote_kind: string | null;
  /** e.g. "308:190:71" (yes:no:abstain). */
  result: string | null;
  majority: string | null;
};

export type ProcedureMilestone = {
  date: string;
  chamber: 'BT' | 'BR' | 'BV' | 'EK';
  name: string;
  /** Absent on items written before documents and decisions were added. */
  document_kind?: 'Drucksache' | 'Plenarprotokoll' | null;
  document_number?: string | null;
  url?: string | null;
  /** 1-based PDF page; DIP's own anchor names the printed page. */
  pdf_page?: number | null;
  decisions?: StageDecision[];
  /** A checked model summary of its Drucksache. */
  summary?: string | null;
};

/** `procedures/{vorgang_id}` (`wahlchat_common.procedures.ProcedureRecord`),
 * reduced to what the chat's anchor card shows. */
export type StoredProcedure = {
  vorgang_id: string;
  titel: string;
  latest_stage: string | null;
  /** ISO day, `YYYY-MM-DD`. */
  latest_stage_on: string | null;
  /** As on `ProcedureSummary`: the procedures job's translations. */
  translations?: Partial<
    Record<Exclude<FeedLocale, 'de'>, ProcedureTranslation>
  >;
};

export type FeedEdition = {
  id: string;
  parliament: DigestParliamentId;
  parliament_name: string;
  region: string;
  /** ISO day, `YYYY-MM-DD`. */
  date: string;
  protocols: { protocol_id: string; pdf_url: string | null }[];
  item_ids: string[];
};

export type PoliticianMembershipLevel =
  | 'chair'
  | 'vice_chair'
  | 'spokesperson'
  | 'member'
  | 'deputy';

export type PoliticianMembership = {
  gremium: string;
  /** As published: "Obfrau", "Stellvertretendes Mitglied", ... */
  role: string;
  level: PoliticianMembershipLevel;
  kind: 'ausschuss' | 'sonstige';
  url: string | null;
};

export type DisclosureLine = {
  text: string;
  /** 1 for the clients and income listed under an activity. */
  level: number;
};

export type Disclosures = {
  sections: {
    heading: string | null;
    entries: { lines: DisclosureLine[] }[];
  }[];
  /** A text on its own, e.g. "Keine veröffentlichungspflichtigen Angaben." */
  note: string | null;
  link: string | null;
  link_phrase: string | null;
};

export type RollCallVote = {
  /** ISO day. */
  day: string;
  title: string;
  /** The vote's own page on bundestag.de. */
  url: string | null;
  vote: 'yes' | 'no' | 'abstain' | 'absent' | 'other';
  /** As published: "ja", "nein", "enthalten", "nicht abg." */
  label: string;
};

/**
 * Firestore `politicians/{mdb_id}`: a member of the Bundestag as the
 * Bundestag publishes them (MdB-Stammdaten and the profile on bundestag.de),
 * written by the feed builder. See `feed/politicians.py`.
 */
export type Politician = {
  mdb_id: string;
  bio_id: string | null;
  title: string | null;
  first_name: string;
  last_name: string;
  name: string;
  birth_date: string | null;
  fraktion: string | null;
  partei: string | null;
  beruf: string | null;
  land: string | null;
  wahlkreis: { number: string; name: string } | null;
  /** As published: "direkt" or "Landesliste". */
  elected: string | null;
  offices: {
    function: string;
    institution: string;
    kind: 'government' | 'parliament' | 'fraktion';
  }[];
  /** ISO days; `end` is null for the current Wahlperiode. */
  terms: { wp: number; start: string; end: string | null }[];
  memberships: PoliticianMembership[];
  disclosures: Disclosures | null;
  photo_url: string | null;
  photo_credit: string | null;
  bio_url: string | null;
  /** The profile's "Stand", as printed. */
  source_stand: string | null;
  last_changed: string | null;
  fetched_at: string;
  /** The latest namentliche Abstimmungen, newest first; absent on records
   * written before they were read. */
  votes?: RollCallVote[];
  votes_checked_at?: string | null;
  /** "roster" for a speaker from outside the Bundestag: only party and
   * office, kept by hand. Absent on records written before. */
  source?: 'bundestag' | 'roster';
  /** The record's German texts (offices, Gremien and roles, Beruf, vote
   * titles, disclosure headings) translated; names stay as published. A
   * text without a pair is shown in German. */
  translations?: Partial<
    Record<Exclude<FeedLocale, 'de'>, { texts: TranslatedText[] }>
  >;
};

/** One parliament's recent editions and their items. */
export type ParliamentFeed = { editions: FeedEdition[]; items: FeedItem[] };

/** A slice of one parliament's feed: the editions from `from` on, newest
 * first. `from` is the cursor for the next older slice; `hasOlder` says
 * whether there is one. */
export type FeedPage = ParliamentFeed & {
  from: string | null;
  hasOlder: boolean;
};

/** A plenary sitting on the parliament's published agenda. */
export type PlenarySitting = {
  /** ISO day, `YYYY-MM-DD`. */
  date: string;
  number: number;
};

/** A sitting week of the official calendar. `sittings` is known only once
 * the week's agenda is published, about a week ahead. */
export type SittingWeek = {
  start: string;
  end: string;
  sittings: PlenarySitting[] | null;
};

/** The parliament's sitting weeks from `since` (when the feed begins) to
 * several weeks ahead, written by the feed job from bundestag.de. */
export type SittingCalendar = {
  parliament: DigestParliamentId;
  /** ISO day the feed begins; the month grid reaches back to it. */
  since: string;
  weeks: SittingWeek[];
  sources: string[];
  checked_at: string;
};
