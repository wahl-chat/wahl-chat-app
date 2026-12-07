import {
  getStimmtsContent,
  getStimmtsStatus,
} from '@/lib/firebase/firebase-server';
import { claimSend, sendToTopic } from '@/lib/firebase/push-admin';
import { bearerMatches } from '@/lib/push/bearer';
import { pushOrigin } from '@/lib/push/fcm';
import { pushT } from '@/lib/push/i18n';
import { stimmtsMessage } from '@/lib/push/messages';
import { planStimmtsPush } from '@/lib/push/schedule';
import { appEnv, appIdentity } from '@/lib/pwa/app-env';
import { localizedPuzzle } from '@/lib/stimmts/translation';
import { type NextRequest, NextResponse } from 'next/server';

// Vercel Cron calls this at two UTC hours (`vercel.json`) with `CRON_SECRET`;
// the plan lets through the one that is 8 o'clock in Berlin.
export const maxDuration = 300;

// A reminder that arrives in the evening is noise; the next day's replaces it.
const TTL_SECONDS = 12 * 60 * 60;

export async function GET(request: NextRequest) {
  if (
    !bearerMatches(
      request.headers.get('authorization'),
      process.env.CRON_SECRET,
    )
  ) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const now = new Date();
  // Test sends skip the hour, on a dev deployment only.
  const force =
    process.env.VERCEL_ENV !== 'production' &&
    request.nextUrl.searchParams.get('force') === '1';
  try {
    const plan = planStimmtsPush({
      status: await getStimmtsStatus(),
      content: await getStimmtsContent(),
      now,
      force,
    });
    if (!plan.send) {
      return NextResponse.json({ sent: false, reason: plan.reason });
    }
    if (!(await claimSend(`stimmts_${plan.date}`))) {
      return NextResponse.json({ sent: false, reason: 'already sent' });
    }
    const report = await sendToTopic({
      topic: 'stimmts',
      build: (locale) => {
        const t = pushT(locale);
        return stimmtsMessage({
          title: t('stimmts.title'),
          body: t('stimmts.body', {
            name: localizedPuzzle(plan.puzzle, locale).shortName,
          }),
          play: t('stimmts.play'),
        });
      },
      origin: pushOrigin(appEnv(), request.nextUrl.origin),
      iconDir: appIdentity().iconDir,
      ttlSeconds: TTL_SECONDS,
    });
    console.info('Stimmt’s? push', plan.date, report);
    return NextResponse.json({ sent: true, date: plan.date, ...report });
  } catch (error) {
    console.error('Failed to send the Stimmt’s? push', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 },
    );
  }
}
