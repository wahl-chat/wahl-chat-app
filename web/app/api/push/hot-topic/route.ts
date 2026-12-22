import { rejectUnlessBearer } from '@/lib/bearer-secret';
import { localized } from '@/lib/daily/editions';
import { getParliamentFeedAllLanguages } from '@/lib/firebase/firebase-server';
import { claimSend, sendToTopic } from '@/lib/firebase/push-admin';
import { pushOrigin } from '@/lib/push/fcm';
import { newestHotTopic } from '@/lib/push/hot-topic';
import { messagesByLocale } from '@/lib/push/i18n';
import { hotTopicMessage } from '@/lib/push/messages';
import { appEnv, appIdentity } from '@/lib/pwa/app-env';
import { getTranslations } from 'next-intl/server';
import { type NextRequest, NextResponse } from 'next/server';

// The feed job calls this after a run that wrote items, once the newest day
// is final and the web cache is cleared. Each sitting day is pushed once, so
// an early call would fix the wrong debate for good: the route has its own
// secret (PUSH_SECRET), not the cache-bust one every seeding developer holds.
export const maxDuration = 300;

const TTL_SECONDS = 24 * 60 * 60;

export async function POST(request: NextRequest) {
  const rejected = rejectUnlessBearer(request, 'PUSH_SECRET');
  if (rejected) {
    return rejected;
  }
  try {
    const hot = newestHotTopic(
      await getParliamentFeedAllLanguages('bundestag'),
      new Date(),
    );
    if (!hot) {
      return NextResponse.json({ sent: false, reason: 'no fresh Hot Topic' });
    }
    if (!(await claimSend(`hot_topic_${hot.date}`))) {
      return NextResponse.json({ sent: false, reason: 'already sent' });
    }
    const poster = hot.item.debate?.card_video?.poster_url ?? null;
    const messages = await messagesByLocale(async (locale) => {
      const t = await getTranslations({
        locale,
        namespace: 'push.notification.hotTopic',
      });
      return hotTopicMessage(
        {
          title: t('title'),
          headline: localized(hot.item, locale).headline,
          read: t('read'),
          later: t('later'),
        },
        hot.item.id,
        poster,
      );
    });
    const report = await sendToTopic({
      topic: 'hot_topic',
      messages,
      origin: pushOrigin(appEnv(), request.nextUrl.origin),
      iconDir: appIdentity().iconDir,
      ttlSeconds: TTL_SECONDS,
    });
    console.info('Hot Topic push', hot.date, hot.item.id, report);
    return NextResponse.json({
      sent: true,
      date: hot.date,
      item: hot.item.id,
      ...report,
    });
  } catch (error) {
    console.error('Failed to send the Hot Topic push', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 },
    );
  }
}
