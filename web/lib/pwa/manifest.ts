import type { MetadataRoute } from 'next';
import type { AppIdentity } from './app-env';

const ICON_SIZES = [192, 512] as const;

// One manifest per site, in German: the installed app starts on / and the
// middleware sends readers who chose another language on from there.
export function buildManifest({
  name,
  shortName,
  iconDir,
}: AppIdentity): MetadataRoute.Manifest {
  return {
    // Changing the id makes browsers treat the app as a different one.
    id: '/',
    name,
    short_name: shortName,
    description:
      'Bundestag kompakt: Debatten und Abstimmungen mit Quellen, dazu Parteipositionen im Chat.',
    start_url: '/',
    scope: '/',
    lang: 'de',
    dir: 'ltr',
    display: 'standalone',
    theme_color: '#ffffff',
    background_color: '#ffffff',
    categories: ['news', 'politics', 'education'],
    // Separate entries: Chrome advises against "any maskable" on one icon,
    // since a maskable icon shown uncropped looks too small.
    icons: [
      ...ICON_SIZES.map((size) => ({
        src: `${iconDir}/icon-${size}.png`,
        sizes: `${size}x${size}`,
        type: 'image/png',
        purpose: 'any' as const,
      })),
      ...ICON_SIZES.map((size) => ({
        src: `${iconDir}/maskable-${size}.png`,
        sizes: `${size}x${size}`,
        type: 'image/png',
        purpose: 'maskable' as const,
      })),
    ],
  };
}
