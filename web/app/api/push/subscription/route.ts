import { verifyFirebaseIdToken } from '@/lib/firebase/page-visit-admin';
import {
  deleteSubscription,
  upsertSubscription,
} from '@/lib/firebase/push-admin';
import {
  parseSubscriptionDelete,
  parseSubscriptionUpsert,
} from '@/lib/push/topics';
import { type NextRequest, NextResponse } from 'next/server';

// The device's push token, written only here so a client can never read or
// rewrite another device's subscription.

async function callerUid(request: NextRequest): Promise<string | null> {
  const token = request.headers.get('authorization')?.split(' ')[1];
  if (!token) {
    return null;
  }
  try {
    return (await verifyFirebaseIdToken(token)).uid;
  } catch {
    return null;
  }
}

export async function PUT(request: NextRequest) {
  const uid = await callerUid(request);
  if (!uid) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const parsed = parseSubscriptionUpsert(
    await request.json().catch(() => null),
  );
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  try {
    await upsertSubscription(uid, parsed.data);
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
  const uid = await callerUid(request);
  if (!uid) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const parsed = parseSubscriptionDelete(
    await request.json().catch(() => null),
  );
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  try {
    await deleteSubscription(uid, parsed.data.token);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error('Failed to delete push subscription', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 },
    );
  }
}
