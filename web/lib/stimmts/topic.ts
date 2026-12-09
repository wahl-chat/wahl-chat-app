import type { Topic } from '@/components/topics/topics.data';
import type { Locale } from '@/i18n/locales';
import type de from '@/messages/de/stimmts.json';
import { stimmtsT } from './i18n';

/** A topic id of the parliament feed (`lib/daily/topics.ts`). */
export type FeedTopic = Topic | 'other';

/**
 * Each puzzle's free-form `topic` word, mapped to the feed topic whose dot
 * colour it shows (`topicColor` in `lib/daily/palette.ts`). The feed has fewer,
 * broader topics, so several words share one. The validator rejects a word
 * missing here, so a new topic word cannot silently lose its dot.
 */
export const FEED_TOPIC_BY_STIMMTS_TOPIC: Record<string, FeedTopic> = {
  // The feed has no energy topic; energy policy sits with climate policy,
  // even where a vote is about prices (Tankrabatt, Stromsteuer).
  Energie: 'climate_environment',
  Umwelt: 'climate_environment',
  Migration: 'migration_integration',
  Asyl: 'migration_integration',
  Verkehr: 'transport_infrastructure',
  Gesundheit: 'health_care',
  Steuern: 'economy_finance',
  Haushalt: 'economy_finance',
  // Consumer contracts are about money people spend, which readers look for
  // under the economy rather than under justice.
  Verbraucherschutz: 'economy_finance',
  Wohnen: 'housing_rent',
  Rente: 'social_labor',
  Soziales: 'social_labor',
  Arbeit: 'social_labor',
  Recht: 'security_justice',
  'Innere Sicherheit': 'security_justice',
  Bildung: 'education_research',
  Außenpolitik: 'foreign_policy_europe',
  // The feed has no defence topic, and its security topic is explicitly the
  // internal one. The Bundeswehr faces outward (Wehrdienst, Ukraine aid,
  // missions abroad), so defence goes with foreign policy.
  Verteidigung: 'foreign_policy_europe',
  // No feed topic covers sport; the feed itself files such items as `other`.
  Sport: 'other',
};

export function feedTopicFor(topic: string): FeedTopic | undefined {
  return Object.hasOwn(FEED_TOPIC_BY_STIMMTS_TOPIC, topic)
    ? FEED_TOPIC_BY_STIMMTS_TOPIC[topic]
    : undefined;
}

type TopicKey = keyof typeof de.topics;

/**
 * The puzzles' topic words are German data, matched as they are above; only
 * the word shown is translated, by this key.
 */
const TOPIC_KEYS: Record<string, TopicKey> = {
  Energie: 'energy',
  Umwelt: 'environment',
  Migration: 'migration',
  Asyl: 'asylum',
  Verkehr: 'transport',
  Gesundheit: 'health',
  Steuern: 'taxes',
  Haushalt: 'budget',
  Verbraucherschutz: 'consumerProtection',
  Wohnen: 'housing',
  Rente: 'pensions',
  Soziales: 'social',
  Arbeit: 'labour',
  Recht: 'law',
  'Innere Sicherheit': 'internalSecurity',
  Bildung: 'education',
  Außenpolitik: 'foreignPolicy',
  Verteidigung: 'defence',
  Sport: 'sport',
};

/** The topic word as the reader's language says it; unknown words as stored. */
export function topicLabel(topic: string, locale: Locale): string {
  return Object.hasOwn(TOPIC_KEYS, topic)
    ? stimmtsT(locale)(`topics.${TOPIC_KEYS[topic]}`)
    : topic;
}
