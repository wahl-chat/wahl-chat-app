'use client';

import { tagAppUrl } from '@/lib/pwa/analytics-tag';
import { displayMode } from '@/lib/pwa/display-mode';
import { Analytics, type BeforeSendEvent } from '@vercel/analytics/react';

function beforeSend(event: BeforeSendEvent): BeforeSendEvent {
  return displayMode() === 'standalone'
    ? { ...event, url: tagAppUrl(event.url) }
    : event;
}

/** Vercel Analytics, with the installed app's traffic marked. */
export default function VercelAnalytics() {
  return <Analytics beforeSend={beforeSend} />;
}
