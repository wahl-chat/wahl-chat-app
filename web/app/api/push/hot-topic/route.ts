import { localized } from '@/lib/daily/editions';
import { getParliamentFeed } from '@/lib/firebase/firebase-server';
import { claimSend, sendToTopic } from '@/lib/firebase/push-admin';
import { bearerMatches } from '@/lib/push/bearer';
import { pushOrigin } from '@/lib/push/fcm';
import { newestHotTopic } from '@/lib/push/hot-topic';
import { pushT } from '@/lib/push/i18n';
import { hotTopicMessage } from '@/lib/push/messages';
import { appEnv, appIdentity } from '@/lib/pwa/app-env';
import { type NextRequest, NextResponse } from 'next/server';

// The feed job calls this after a run that wrote items, right after it has
// cleared the web cache, with the secret it uses for that (REVALIDATE_SECRET).
// Each sitting day is pushed once, on the first call that finds its Hot Topic.
export const maxDuration = 300;

const TTL_SECONDS = 24 * 60 * 60;

export async function POST(request: NextRequest) {
  if (
    !bearerMatches(
      request.headers.get('authorization'),
      process.env.REVALIDATE_SECRET,
    )
  ) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const hot = newestHotTopic(
      await getParliamentFeed('bundestag'),
      new Date(),
    );
    if (!hot) {
      return NextResponse.json({ sent: false, reason: 'no fresh Hot Topic' });
    }
    if (!(await claimSend(`hot_topic_${hot.date}`))) {
      return NextResponse.json({ sent: false, reason: 'already sent' });
    }
    const poster = hot.item.debate?.card_video?.poster_url ?? null;
    const report = await sendToTopic({
      topic: 'hot_topic',
      build: (locale) => {
        const t = pushT(locale);
        return hotTopicMessage(
          {
            title: t('hotTopic.title'),
            headline: localized(hot.item, locale).headline,
            read: t('hotTopic.read'),
            later: t('hotTopic.later'),
          },
          hot.item.id,
          poster,
        );
      },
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
