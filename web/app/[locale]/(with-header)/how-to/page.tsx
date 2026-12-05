import ContactCard from '@/components/home/contact-card';
import GitHubCard from '@/components/home/github-card';
import SupportUsCard from '@/components/home/support-us-card';
import HowTo from '@/components/how-to';
import { DEFAULT_LOCALE, isLocale } from '@/i18n/locales';
import { localeAlternates } from '@/lib/seo';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

type Props = {
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: requested } = await params;
  const locale = isLocale(requested) ? requested : DEFAULT_LOCALE;
  const t = await getTranslations({ locale, namespace: 'howTo' });

  return {
    title: t('meta.title'),
    description: t('meta.description'),
    alternates: localeAlternates('/how-to', locale),
  };
}

/** The how-to, plus the ways to support and reach us: the one page about
 * wahl.chat itself rather than the feed or an election. */
async function HowToPage() {
  const t = await getTranslations('howTo');
  const underline = (chunks: React.ReactNode) => (
    <span className="underline">{chunks}</span>
  );

  return (
    <>
      <h1 className="my-4 text-xl font-bold md:text-2xl">
        {t.rich('heading', { underline })}
      </h1>
      <HowTo />
      <section
        aria-labelledby="about-wahl-chat"
        className="mt-10 flex flex-col gap-4"
      >
        <h2 id="about-wahl-chat" className="text-lg font-bold">
          {t.rich('aboutHeading', { underline })}
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          <SupportUsCard titleAs="h3" />
          <ContactCard titleAs="h3" />
          <GitHubCard titleAs="h3" fullWidth />
        </div>
      </section>
    </>
  );
}

export default HowToPage;
