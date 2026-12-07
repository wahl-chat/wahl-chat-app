import { redirectLocalized } from '@/i18n/server-navigation';

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * The feed's brand as an address, for print and social links: the feed.
 * The query is kept, so campaign parameters reach the page. Temporary, so
 * the address stays free to become a page of its own.
 */
async function HalloPolitikRedirect({ searchParams }: Props) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item !== undefined) {
        params.append(key, item);
      }
    }
  }
  const query = params.toString();
  return redirectLocalized(query ? `/?${query}` : '/');
}

export default HalloPolitikRedirect;
