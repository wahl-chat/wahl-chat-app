import { AnonymousAuthProvider } from '@/components/anonymous-auth';
import { Toaster } from '@/components/ui/sonner';

import AuthServiceWorkerProvider from '@/components/providers/auth-service-worker-provider';
import { MediaViewerProvider } from '@/components/providers/media-viewer-provider';
import { ThemeProvider } from '@/components/providers/theme-provider';
import VercelAnalytics from '@/components/providers/vercel-analytics';
import { TooltipProvider } from '@/components/ui/tooltip';
import { DirectionProvider } from '@radix-ui/react-direction';
import type { Metadata, Viewport } from 'next';
import '../globals.css';
// pdf.js text-layer positioning for the citation PDF viewer. Imported here, NOT
// in the dynamically imported viewer chunk: CSS imported only from a
// next/dynamic(ssr:false) chunk is dropped in some dev/HMR paths, and without
// it the text layer flows below the canvas instead of overlaying it.
import 'react-pdf/dist/esm/Page/TextLayer.css';
import PageVisitProvider from '@/components/providers/page-visit-provider';
import StudyStatusProvider from '@/components/providers/study-status-provider';
import TenantProvider from '@/components/providers/tenant-provider';
import { PushPromptProvider } from '@/components/push/push-prompt-provider';
import PwaInstallProvider from '@/components/pwa/pwa-install-provider';
import { LOCALES, LOCALE_INFO } from '@/i18n/locales';
import { routing } from '@/i18n/routing';
import { TENANT_ID_HEADER } from '@/lib/constants';
import { socialMediaConfig } from '@/lib/contact-config';
import { getTenant } from '@/lib/firebase/firebase-admin';
import { getUser } from '@/lib/firebase/firebase-server';
import { appIdentity } from '@/lib/pwa/app-env';
import { DISPLAY_MODE_SCRIPT } from '@/lib/pwa/display-mode';
import { EARLY_PROMPT_SCRIPT } from '@/lib/pwa/early-prompt';
import {
  BASE_URL,
  LOGO_IMAGE_URL,
  ORGANIZATION_ID,
  WEBSITE_ID,
  localizedUrl,
  productionRobots,
  resolveLocale,
} from '@/lib/seo';
import { CTEC_LINK } from '@/lib/site-links';
import { PRESENCE_SCRIPT } from '@/lib/stimmts/presence';
import { IS_EMBEDDED } from '@/lib/utils';
import { LazyMotion, domAnimation } from 'motion/react';
import { NextIntlClientProvider, hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = resolveLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'meta' });
  const title = t('title');
  const description = t('description');
  const app = appIdentity();

  return {
    metadataBase: new URL('https://wahl.chat'),
    title: {
      default: title,
      template: '%s | wahl.chat',
    },
    description,
    applicationName: 'wahl.chat',
    // Lets iOS open the home-screen app standalone, under the app's name.
    appleWebApp: {
      capable: true,
      title: app.shortName,
      statusBarStyle: 'default',
    },
    // Listed by hand: setting `icons` at all makes Next drop the app/icon.*
    // files it would otherwise link, and the apple icon differs per build.
    icons: {
      icon: [
        { url: '/icon.svg', type: 'image/svg+xml' },
        { url: '/icon.png', type: 'image/png', sizes: '96x96' },
      ],
      apple: `${app.iconDir}/apple-touch-icon.png`,
    },
    keywords: t('keywords').split(', '),
    robots: productionRobots,
    openGraph: {
      title: {
        default: title,
        template: `%s | ${title}`,
      },
      description,
      images: [LOGO_IMAGE_URL],
      url: localizedUrl('/', locale),
      siteName: 'wahl.chat',
      locale: LOCALE_INFO[locale].openGraph,
      // Einfache Sprache shares German's de_DE, so it is named once.
      alternateLocale: [
        ...new Set(LOCALES.map((l) => LOCALE_INFO[l].openGraph)),
      ].filter((og) => og !== LOCALE_INFO[locale].openGraph),
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      site: '@wahl_chat',
      creator: '@wahl_chat',
      title,
      description,
      images: [LOGO_IMAGE_URL],
    },
  };
}

// Without viewport-fit=cover, env(safe-area-inset-*) is always 0, and the
// installed iOS app puts fixed bottom bars under the home indicator.
export const viewport: Viewport = {
  viewportFit: 'cover',
};

const LIGHT_THEME_COLOR = 'hsl(0 0% 100%)';
const DARK_THEME_COLOR = 'hsl(240deg 10% 3.92%)';
const THEME_COLOR_SCRIPT = `\
(function() {
  var html = document.documentElement;
  var meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    document.head.appendChild(meta);
  }
  function updateThemeColor() {
    var isDark = html.classList.contains('dark');
    meta.setAttribute('content', isDark ? '${DARK_THEME_COLOR}' : '${LIGHT_THEME_COLOR}');
  }
  var observer = new MutationObserver(updateThemeColor);
  observer.observe(html, { attributes: true, attributeFilter: ['class'] });
  updateThemeColor();
})();`;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function RootLayout({
  children,
  params,
}: Readonly<{
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'meta' });
  const headersList = await headers();
  const tenantId = headersList.get(TENANT_ID_HEADER);
  const tenant = await getTenant(tenantId);
  const user = await getUser();

  return (
    <html
      lang={LOCALE_INFO[locale].lang}
      dir={LOCALE_INFO[locale].dir}
      data-locale={locale}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: THEME_COLOR_SCRIPT,
          }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: PRESENCE_SCRIPT,
          }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: DISPLAY_MODE_SCRIPT,
          }}
        />
        {!IS_EMBEDDED && (
          <script
            dangerouslySetInnerHTML={{
              __html: EARLY_PROMPT_SCRIPT,
            }}
          />
        )}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@graph': [
                {
                  '@type': 'Organization',
                  '@id': ORGANIZATION_ID,
                  name: 'wahl.chat',
                  url: BASE_URL,
                  logo: `${BASE_URL}/images/logo.webp`,
                  email: socialMediaConfig.email.replace('mailto:', ''),
                  description: t('organizationDescription'),
                  // sameAs is how a search engine resolves the brand to a single
                  // entity, which is what decides exact-brand queries.
                  sameAs: [
                    socialMediaConfig.instagram,
                    socialMediaConfig.linkedin,
                    socialMediaConfig.x,
                    'https://github.com/wahl-chat',
                  ],
                  // The legal entity behind the brand; c-tec.org publishes
                  // the same @id, so search engines join the two.
                  parentOrganization: {
                    '@type': 'NGO',
                    '@id': 'https://www.c-tec.org/#organization',
                    name: 'Center for Tech-Enabled Citizenship (CTEC) gUG (haftungsbeschränkt)',
                    url: CTEC_LINK,
                  },
                },
                {
                  '@type': 'WebSite',
                  '@id': WEBSITE_ID,
                  name: 'wahl.chat',
                  // The feed on / is published as Hallo Politik; naming it
                  // here ties searches for the brand to this site.
                  alternateName: ['Hallo Politik', 'Hello Politik'],
                  url: BASE_URL,
                  inLanguage: LOCALE_INFO[locale].lang,
                  publisher: { '@id': ORGANIZATION_ID },
                  description: t('websiteDescription'),
                },
              ],
            }),
          }}
        />
      </head>
      <NextIntlClientProvider>
        {/* Radix reads the direction from context, not from <html dir>:
            without it menus open and arrow keys move the wrong way. */}
        <DirectionProvider dir={LOCALE_INFO[locale].dir}>
          <AuthServiceWorkerProvider />
          {!IS_EMBEDDED && <PwaInstallProvider />}
          <TooltipProvider>
            <AnonymousAuthProvider user={user}>
              <TenantProvider tenant={tenant}>
                <body>
                  <LazyMotion features={domAnimation}>
                    <ThemeProvider
                      attribute="class"
                      enableSystem={!IS_EMBEDDED}
                      disableTransitionOnChange
                    >
                      <StudyStatusProvider>
                        <PushPromptProvider enabled={!IS_EMBEDDED}>
                          <MediaViewerProvider>{children}</MediaViewerProvider>
                        </PushPromptProvider>
                      </StudyStatusProvider>
                    </ThemeProvider>
                    <Toaster expand duration={1500} position="top-right" />
                    {/* <LoginReminderToast /> */}
                    {/* TODO: implement again when problems are fixed <IframeChecker /> */}
                    <PageVisitProvider embedded={IS_EMBEDDED} />
                    <VercelAnalytics />
                  </LazyMotion>
                </body>
              </TenantProvider>
            </AnonymousAuthProvider>
          </TooltipProvider>
        </DirectionProvider>
      </NextIntlClientProvider>
    </html>
  );
}
