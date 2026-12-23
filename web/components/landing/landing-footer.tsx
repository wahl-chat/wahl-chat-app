import Logo from '@/components/chat/logo';
import { ThemeModeToggle } from '@/components/chat/theme-mode-toggle';
import { CtecCredit } from '@/components/ctec-credit';
import HomeSocialMediaIcon from '@/components/icons/home-social-media-icon';
import { LocaleSwitcher } from '@/components/locale/locale-switcher';
import { TranslationNotice } from '@/components/locale/translation-notice';
import { Separator } from '@/components/ui/separator';
import { Link } from '@/i18n/navigation';
import { electionContexts, getNextUpcomingElection } from '@/lib/elections';
import { getContexts } from '@/lib/firebase/firebase-server';
import { SITE_LINKS, type SiteLink, sourcesLink } from '@/lib/site-links';
import { IS_EMBEDDED } from '@/lib/utils';
import { useTranslations } from 'next-intl';
import { getTranslations } from 'next-intl/server';

/**
 * The landing page's footer.
 *
 * Separate from components/footer.tsx, which is a client component with a
 * fixed h-footer built for the chat shell, and whose Quellen link falls back
 * to the bare /sources geo-redirect. Labels and hrefs come from site-links.ts
 * so the two cannot drift.
 *
 * Impressum and Datenschutz are not optional: they must be one click away
 * from every page. They live in the legal column, which is
 * why the hero no longer carries its own link row.
 */
function FooterColumn({
  label,
  links,
}: {
  label: string;
  links: SiteLink[];
}) {
  const t = useTranslations('nav');
  if (links.length === 0) return null;

  return (
    <nav aria-label={label} className="flex flex-col gap-2">
      {/* A <p>, not a heading: the footer should not add h2s that compete with
          the page's content sections. The labelled nav names it for AT. */}
      <p className="text-sm font-semibold text-foreground">{label}</p>

      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className="text-sm text-muted-foreground transition-colors hover:text-foreground"
          {...(link.external && {
            target: '_blank',
            rel: 'noopener noreferrer',
          })}
        >
          {t(link.label, link.values)}
        </Link>
      ))}
    </nav>
  );
}

async function LandingFooter() {
  const t = await getTranslations('landing.footer');
  const contexts = electionContexts(await getContexts());
  const featured = getNextUpcomingElection(contexts) ?? contexts[0];

  const productLinks: SiteLink[] = [
    SITE_LINKS.howTo,
    ...(featured ? [sourcesLink(featured.context_id)] : []),
    ...(featured
      ? [
          {
            href: `/${featured.context_id}`,
            label: 'toElection' as const,
            values: { name: featured.name },
          },
        ]
      : []),
  ];

  const aboutLinks: SiteLink[] = [
    SITE_LINKS.aboutUs,
    SITE_LINKS.donate,
    SITE_LINKS.github,
    ...(IS_EMBEDDED ? [] : [SITE_LINKS.press]),
  ];

  return (
    <footer className="w-full border-t border-border px-5 py-12 md:py-16">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-10">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-4">
            <Logo variant="small" className="size-6" />

            {!IS_EMBEDDED && (
              <div className="flex items-center gap-3">
                <HomeSocialMediaIcon type="instagram" className="size-5" />
                <HomeSocialMediaIcon type="linkedin" className="size-5" />
                <HomeSocialMediaIcon type="x" className="size-5" />
                <HomeSocialMediaIcon type="email" className="size-5" />
              </div>
            )}
          </div>

          <FooterColumn label={t('product')} links={productLinks} />
          <FooterColumn label={t('about')} links={aboutLinks} />
          <FooterColumn
            label={t('legal')}
            links={[SITE_LINKS.imprint, SITE_LINKS.privacy]}
          />
        </div>

        <Separator />

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-2">
            <p className="text-xs text-muted-foreground">
              © {new Date().getFullYear()} wahl.chat · <CtecCredit />
            </p>
            <TranslationNotice kind="site" />
          </div>

          {/* The landing page has no header, so this is the only place a
              visitor can change the language or theme — elsewhere the header
              and the shared footer carry them. */}
          <div className="flex items-center gap-1">
            <LocaleSwitcher align="end" className="h-8 gap-1.5 px-2 text-sm" />
            <ThemeModeToggle align="end" />
          </div>
        </div>
      </div>
    </footer>
  );
}

export default LandingFooter;
