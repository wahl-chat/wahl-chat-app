/** On the feed's URL, opens the install guide: what the install card's QR code
 * leads a phone to. */
export const INSTALL_PARAM = 'app';

/** The URL without the parameter, or `null` when it does not ask for the
 * guide. Dropped once read, so a reload or a shared link does not reopen it. */
export function withoutInstallParam(href: string): string | null {
  const url = new URL(href);
  if (!url.searchParams.has(INSTALL_PARAM)) {
    return null;
  }
  url.searchParams.delete(INSTALL_PARAM);
  return url.toString();
}

/** Rendered by scripts/generate-install-qr.swift, one per language. */
export function installQrSrc(locale: string): string {
  return `/pwa/install-qr/${locale}.svg`;
}
