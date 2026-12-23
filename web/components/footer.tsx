'use client';

import { CtecCredit } from '@/components/ctec-credit';
import { TranslationNotice } from '@/components/locale/translation-notice';
import { Link } from '@/i18n/navigation';
import { SITE_LINKS, sourcesLink } from '@/lib/site-links';
import { useTranslations } from 'next-intl';
import Logo from './chat/logo';
import { ThemeModeToggle } from './chat/theme-mode-toggle';
import FeedbackDialog from './feedback-dialog';
import HomeSocialMediaIcon from './icons/home-social-media-icon';
import { useCurrentContext } from './providers/context-provider';

function Footer() {
  const t = useTranslations('nav');
  const tFooter = useTranslations('footer');
  const context = useCurrentContext({ optional: true });
  // Outside a ContextProvider there is no election to point at; middleware
  // resolves the bare path by region.
  const sources = context
    ? sourcesLink(context.context_id)
    : { href: '/sources', label: 'sources' as const };

  return (
    <>
      {/* Above the footer, whose height the layouts reserve. */}
      <TranslationNotice
        kind="site"
        className="border-t px-4 py-3 text-center"
      />
      <footer className="flex h-footer w-full flex-col items-center justify-center gap-4 border-t p-4 text-xs text-muted-foreground md:flex-row">
        <div className="flex items-center gap-2">
          <Logo className="size-5" variant="small" />
          <CtecCredit />
        </div>

        <section className="flex grow flex-wrap items-center justify-center gap-2 underline md:justify-end">
          <Link href={SITE_LINKS.howTo.href}>{t(SITE_LINKS.howTo.label)}</Link>
          <Link href={SITE_LINKS.donate.href}>
            {t(SITE_LINKS.donate.label)}
          </Link>
          <Link href={SITE_LINKS.aboutUs.href}>
            {t(SITE_LINKS.aboutUs.label)}
          </Link>
          <Link href={sources.href}>{t(sources.label)}</Link>
          <Link href={SITE_LINKS.github.href} target="_blank">
            {t(SITE_LINKS.github.label)}
          </Link>
          <Link href={SITE_LINKS.press.href} target="_blank">
            {t(SITE_LINKS.press.label)}
          </Link>
          <FeedbackDialog>
            <button type="button">{tFooter('feedback')}</button>
          </FeedbackDialog>
          <Link href={SITE_LINKS.imprint.href}>
            {t(SITE_LINKS.imprint.label)}
          </Link>
          <Link href={SITE_LINKS.privacy.href}>
            {t(SITE_LINKS.privacy.label)}
          </Link>
        </section>

        <div className="flex items-center gap-3">
          <HomeSocialMediaIcon type="instagram" className="size-5" />
          <HomeSocialMediaIcon type="linkedin" className="size-5" />
          <HomeSocialMediaIcon type="email" className="size-5" />
          <ThemeModeToggle />
        </div>
      </footer>
    </>
  );
}

export default Footer;
