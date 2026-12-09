import { callerUid } from '@/lib/firebase/auth-admin';
import {
  deleteSubscription,
  tokenAccepted,
  upsertSubscription,
} from '@/lib/firebase/push-admin';
import {
  parseSubscriptionDelete,
  parseSubscriptionUpsert,
} from '@/lib/push/topics';
import { type NextRequest, NextResponse } from 'next/server';

// The device's push token, written only here so a client can never read
// another device's subscription. A signed-in caller (anonymous counts) keeps
// strangers out; the uid itself is not stored.

export async function PUT(request: NextRequest) {
  if (!(await callerUid(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const parsed = parseSubscriptionUpsert(
    await request.json().catch(() => null),
  );
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  try {
    if (!(await tokenAccepted(parsed.data.token))) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 400 });
    }
    await upsertSubscription(parsed.data);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error('Failed to store push subscription', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest) {
  if (!(await callerUid(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const parsed = parseSubscriptionDelete(
    await request.json().catch(() => null),
  );
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  try {
    await deleteSubscription(parsed.data.token);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error('Failed to delete push subscription', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 },
    );
  }
}
