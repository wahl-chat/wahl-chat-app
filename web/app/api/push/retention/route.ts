import { expireStaleSubscriptions } from '@/lib/firebase/push-admin';
import { bearerMatches } from '@/lib/push/bearer';
import { type NextRequest, NextResponse } from 'next/server';

// Vercel Cron calls this daily (`vercel.json`) with `CRON_SECRET` as bearer.
export const maxDuration = 300;

/** A device that has not opened the site for this long is taken off the
 * list; opening it again subscribes it anew while permission stands. */
const MAX_AGE_DAYS = 90;

export async function GET(request: NextRequest) {
  if (
    !bearerMatches(
      request.headers.get('authorization'),
      process.env.CRON_SECRET,
    )
  ) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const removed = await expireStaleSubscriptions(new Date(), MAX_AGE_DAYS);
    console.info('Expired push subscriptions', removed);
    return NextResponse.json({ removed });
  } catch (error) {
    console.error('Failed to expire push subscriptions', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 },
    );
  }
}
