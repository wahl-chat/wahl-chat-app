import { rejectUnlessBearer } from '@/lib/bearer-secret';
import { expireAbandonedOpinions } from '@/lib/firebase/feed-opinions-admin';
import { type NextRequest, NextResponse } from 'next/server';

// Vercel Cron calls this daily (`vercel.json`) with `CRON_SECRET` as bearer.
export const maxDuration = 300;

/** Deletes the feed opinions of readers past retention. */
export async function GET(request: NextRequest) {
  const rejected = rejectUnlessBearer(request, 'CRON_SECRET');
  if (rejected) {
    return rejected;
  }
  try {
    const expired = await expireAbandonedOpinions(new Date());
    console.info('Expired feed opinions', expired);
    return NextResponse.json(expired);
  } catch (error) {
    console.error('Failed to expire feed opinions', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 },
    );
  }
}
