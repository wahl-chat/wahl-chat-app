/** An item's own page, without a language prefix: the next-intl router and
 * `Link` add it. */
export function newsItemPath(key: string): string {
  return `/news/${encodeURIComponent(key)}`;
}
