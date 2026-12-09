/** The UTM source every page view and event from the installed app carries,
 * so the analytics dashboard can split app and browser on any metric. */
export const APP_UTM_SOURCE = 'app';

/** `url` marked as sent from the installed app. A source already in the URL
 * (a campaign link the app was opened with) is kept. */
export function tagAppUrl(url: string): string {
  const parsed = new URL(url);
  if (!parsed.searchParams.has('utm_source')) {
    parsed.searchParams.set('utm_source', APP_UTM_SOURCE);
  }
  return parsed.toString();
}
