import 'server-only';

import { createHash } from 'node:crypto';
import type { Locale } from '@/i18n/locales';
import {
  isGoneToken,
  isRejectedToken,
  toFcmMessage,
  tokenCheckMessage,
} from '@/lib/push/fcm';
import type { PushMessage } from '@/lib/push/messages';
import type { PushTopic, SubscriptionUpsert } from '@/lib/push/topics';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { getAdminApp, getAdminDb } from './firebase-admin-app';

const SUBSCRIPTIONS = 'push_subscriptions';
const SENDS = 'push_sends';
// Bounds one retention run; the next day's run takes the rest.
const RETENTION_SCAN_LIMIT = 2000;
// FCM's limit for one sendEach call.
const BATCH = 500;

/** Doc id: the token itself is long and better not used as a path. */
export function tokenDocId(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

type StoredSubscription = {
  token: string;
  topics: PushTopic[];
  locale: Locale;
};

/**
 * Whether FCM knows `token`, checked with a dry run that delivers nothing.
 * Any string would otherwise be stored and then sent to on every push until
 * retention: FCM answers a malformed token with `invalid-argument`, which a
 * real send never takes as a reason to delete. Other failures are thrown, so
 * the device tries again on its next refresh.
 */
export async function tokenAccepted(token: string): Promise<boolean> {
  try {
    await getMessaging(getAdminApp()).send(tokenCheckMessage(token), true);
    return true;
  } catch (error) {
    if (isRejectedToken((error as { code?: string }).code)) {
      return false;
    }
    throw error;
  }
}

/**
 * Stores the device's token with what it wants. No uid: sending never needs
 * one, and storing it would tie a delivery address to the reader's chats and
 * opinions.
 */
export async function upsertSubscription(
  data: SubscriptionUpsert,
): Promise<void> {
  const ref = getAdminDb()
    .collection(SUBSCRIPTIONS)
    .doc(tokenDocId(data.token));
  const now = Timestamp.now();
  await getAdminDb().runTransaction(async (tx) => {
    const existing = await tx.get(ref);
    tx.set(ref, {
      token: data.token,
      topics: data.topics,
      locale: data.locale,
      created_at: existing.exists ? existing.get('created_at') : now,
      updated_at: now,
      last_seen_at: now,
    });
  });
}

/** Removes the device's subscription. Holding the token is the proof of
 * ownership: it never leaves the device and this server. */
export async function deleteSubscription(token: string): Promise<void> {
  await getAdminDb().collection(SUBSCRIPTIONS).doc(tokenDocId(token)).delete();
}

/**
 * Claims a send, so retries and a second trigger never push twice. Returns
 * false when it was claimed before. A send that fails after the claim is not
 * retried: a missed reminder is better than a doubled one.
 */
export async function claimSend(sendId: string): Promise<boolean> {
  try {
    await getAdminDb()
      .collection(SENDS)
      .doc(sendId)
      .create({ claimed_at: FieldValue.serverTimestamp() });
    return true;
  } catch (error) {
    if ((error as { code?: number }).code === 6) {
      // ALREADY_EXISTS
      return false;
    }
    throw error;
  }
}

export type SendReport = {
  recipients: number;
  delivered: number;
  failed: number;
  removed: number;
};

/**
 * Sends to every device subscribed to `topic`, each in its own language. A
 * device whose stored language has no message is skipped.
 */
export async function sendToTopic({
  topic,
  messages,
  origin,
  iconDir,
  ttlSeconds,
}: {
  topic: PushTopic;
  messages: Partial<Record<Locale, PushMessage>>;
  origin: string;
  iconDir: string;
  ttlSeconds: number;
}): Promise<SendReport> {
  const db = getAdminDb();
  const snapshot = await db
    .collection(SUBSCRIPTIONS)
    .where('topics', 'array-contains', topic)
    .get();
  const report: SendReport = {
    recipients: snapshot.size,
    delivered: 0,
    failed: 0,
    removed: 0,
  };
  const docs = snapshot.docs;
  for (let start = 0; start < docs.length; start += BATCH) {
    const batch = docs.slice(start, start + BATCH).flatMap((doc) => {
      const data = doc.data() as StoredSubscription;
      const message = messages[data.locale];
      return message ? [{ doc, data, message }] : [];
    });
    if (batch.length === 0) continue;
    const response = await getMessaging(getAdminApp()).sendEach(
      batch.map(({ data, message }) =>
        toFcmMessage({
          token: data.token,
          message,
          locale: data.locale,
          origin,
          iconDir,
          ttlSeconds,
        }),
      ),
    );
    report.delivered += response.successCount;
    report.failed += response.failureCount;
    const gone = response.responses.flatMap((result, i) =>
      !result.success && isGoneToken(result.error?.code) ? [batch[i].doc] : [],
    );
    if (gone.length > 0) {
      const writer = db.bulkWriter();
      for (const doc of gone) writer.delete(doc.ref);
      await writer.close();
      report.removed += gone.length;
    }
  }
  return report;
}

/**
 * Deletes subscriptions no device has refreshed for `maxAgeDays`: the app
 * refreshes its token once a day while it is used, so these belong to
 * browsers that are gone or that stopped opening the site.
 */
export async function expireStaleSubscriptions(
  now: Date,
  maxAgeDays: number,
): Promise<number> {
  const db = getAdminDb();
  const cutoff = Timestamp.fromMillis(
    now.getTime() - maxAgeDays * 24 * 60 * 60 * 1000,
  );
  const stale = await db
    .collection(SUBSCRIPTIONS)
    .where('last_seen_at', '<', cutoff)
    .select()
    .limit(RETENTION_SCAN_LIMIT)
    .get();
  if (stale.empty) return 0;
  const writer = db.bulkWriter();
  for (const doc of stale.docs) writer.delete(doc.ref);
  await writer.close();
  return stale.size;
}
