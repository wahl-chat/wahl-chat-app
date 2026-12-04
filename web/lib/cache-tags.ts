export enum CacheTags {
  TENANT = 'tenant',
  PARTIES = 'parties',
  CONTEXTS = 'contexts',
  CONTEXT_PARTIES = 'context_parties',
  PROPOSED_QUESTIONS = 'proposed_questions',
  HOME_PROPOSED_QUESTIONS = 'home_proposed_questions',
  SOURCE_DOCUMENTS = 'source_documents',
  SHAREABLE_CHAT_SESSION_SNAPSHOT = 'shareable_chat_session_snapshot',
  EXAMPLE_QUESTIONS_SHAREABLE_CHAT_SESSIONS = 'example_questions_shareable_chat_sessions',
  WAHL_SWIPER_THESES = 'wahl_swiper_theses',
  // Busted by the backend feed builder (src/feed/bulk.py).
  FEED = 'feed',
  // The Stimmt's? switch; busted by hand after a console edit to show it at once.
  STIMMTS_STATUS = 'stimmts-status',
  // The Stimmt's? puzzles and running order; busted by the content seed
  // (firebase/scripts/seed_stimmts.py).
  STIMMTS_CONTENT = 'stimmts-content',
}

/** Per-election tags so a seed can bust one context without dropping the others. */
export function contextPartiesTag(contextId: string) {
  return `context:${contextId}:parties`;
}

export function contextSourcesTag(contextId: string) {
  return `context:${contextId}:sources`;
}

export function contextQuestionsTag(contextId: string) {
  return `context:${contextId}:questions`;
}

export function contextTag(contextId: string) {
  return `context:${contextId}`;
}
