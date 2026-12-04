import DonationDialog from '@/components/donation-dialog';
import ContactCard from '@/components/home/contact-card';
import GitHubCard from '@/components/home/github-card';
import KnownFrom from '@/components/home/known-from';
import HowToIntro from '@/components/how-to-intro';
import DataSources from '@/components/landing/data-sources';
import LandingFaq from '@/components/landing/landing-faq';
import LandingStats from '@/components/landing/landing-stats';
import JsonLd from '@/components/seo/json-ld';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { electionContexts, splitElectionsByDate } from '@/lib/elections';
import { getContexts } from '@/lib/firebase/firebase-server';
import {
  flattenAccordionContentToText,
  getLandingFaqItems,
} from '@/lib/how-to-content';
import {
  BASE_URL,
  WEBSITE_ID,
  buildFaqPageMainEntity,
  localeAlternates,
  localizedPath,
  resolveLocale,
} from '@/lib/seo';
import { IS_EMBEDDED } from '@/lib/utils';
import { HeartHandshakeIcon } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Image from 'next/image';

type Props = {
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = resolveLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'meta.aboutUs' });
  return {
    title: t('title'),
    description: t('description'),
    alternates: localeAlternates('/about-us', locale),
  };
}

const siteLink = (chunks: React.ReactNode) => (
  <Link href="http://wahl.chat/">{chunks}</Link>
);

/** The address is also the link text, so the message carries it once. */
function emailLink(address: string) {
  return function EmailLink(chunks: React.ReactNode) {
    return <a href={`mailto:${address}`}>{chunks}</a>;
  };
}

function AboutSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex w-full flex-col gap-4">
      {/* Linkable (#rezeption); the jump stops below the sticky header. */}
      <h2
        id={id}
        className="scroll-mt-[calc(var(--header-height,4rem)+1rem)] text-lg font-bold"
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * What wahl.chat is, where its answers come from and who says so, then the
 * people behind it: everything a visitor checks before trusting it, on the
 * page the menu links as "Über uns".
 */
async function AboutUs({ params }: Props) {
  const locale = resolveLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'about' });
  const contexts = electionContexts(await getContexts());
  const { upcoming, past } = splitElectionsByDate(contexts);
  // Between elections there is nothing upcoming; the most recent one's
  // sources still show what an answer rests on.
  const featuredElection = upcoming[0] ?? past[0];
  const pageUrl = `${BASE_URL}${localizedPath('/about-us', locale)}`;

  // The answers are real text in the server HTML (native <details>), so the
  // page can claim them as an FAQ.
  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': ['AboutPage', 'FAQPage'],
    '@id': `${pageUrl}#webpage`,
    url: pageUrl,
    inLanguage: locale,
    isPartOf: { '@id': WEBSITE_ID },
    mainEntity: buildFaqPageMainEntity(
      getLandingFaqItems(locale).map((item) => ({
        question: item.title,
        answer: flattenAccordionContentToText(item.content),
      })),
    ),
  };

  return (
    <div className="mx-auto flex max-w-xl flex-col items-center justify-center gap-12 pt-4">
      <JsonLd data={faqJsonLd} />

      <AboutSection id="was-ist-wahl-chat" title={t('sections.about')}>
        <div className="text-muted-foreground">
          <HowToIntro />
        </div>
      </AboutSection>

      {/* Press coverage and usage figures are the same claim from two sides,
          how wahl.chat has been received, so they share one heading. */}
      {!IS_EMBEDDED && (
        <AboutSection id="rezeption" title={t('sections.reception')}>
          <div className="flex flex-col gap-8">
            <KnownFrom className="my-0 md:mt-0" trailingSeparator={false} />
            <LandingStats electionCount={contexts.length} />
          </div>
        </AboutSection>
      )}

      {featuredElection && (
        <AboutSection id="daten" title={t('sections.data')}>
          <DataSources
            sourcesHref={`/${featuredElection.context_id}/sources`}
          />
        </AboutSection>
      )}

      <AboutSection id="haeufige-fragen" title={t('sections.faq')}>
        <LandingFaq />
      </AboutSection>

      {!IS_EMBEDDED && (
        <AboutSection id="unterstuetzen" title={t('sections.support')}>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="flex items-center justify-between gap-4 rounded-md border border-border p-4 md:col-span-2">
              <div className="flex flex-col">
                <h3 className="font-bold">{t('supportTitle')}</h3>
                <p className="text-sm text-muted-foreground">
                  {t('supportDescription')}
                </p>
              </div>

              <DonationDialog>
                <Button>
                  <HeartHandshakeIcon />
                  {t('donate')}
                </Button>
              </DonationDialog>
            </div>
            <GitHubCard titleAs="h3" />
            <ContactCard titleAs="h3" />
          </div>
        </AboutSection>
      )}

      <div className="relative aspect-[4/3] w-full">
        <Image
          src="/images/team.webp"
          alt={t('teamImageAlt')}
          fill
          sizes="(max-width: 768px) 100vw, 75vw"
          className="object-cover"
        />
      </div>
      <section className="-mt-6 space-y-4">
        <p>
          <span className="font-bold [&_a]:underline">
            {t.rich('founders', { link: siteLink })}{' '}
            <a href="https://www.linkedin.com/in/sebmai/" target="_blank">
              Sebastian
            </a>
            ,{' '}
            <a href="https://www.linkedin.com/in/antonwy/" target="_blank">
              Anton
            </a>
            ,{' '}
            <a
              href="https://www.linkedin.com/in/michel-schimpf-55069b198/"
              target="_blank"
            >
              Michel
            </a>
            ,{' '}
            <a href="https://www.linkedin.com/in/robin-frasch/" target="_blank">
              Robin
            </a>
            ,{' '}
            <a href="https://www.linkedin.com/in/roman-mayr/" target="_blank">
              Roman
            </a>{' '}
          </span>
          {t('foundersCaption')}
        </p>

        <p>{t('story')}</p>
        <p className="[&_a]:underline">
          {t.rich('studentTeam', {
            link: (chunks) => (
              <Link href="https://tum-socialaiclub.de">{chunks}</Link>
            ),
          })}{' '}
          <a
            href="https://www.linkedin.com/in/annika-siefke-424655226/"
            target="_blank"
          >
            Annika
          </a>
          ,{' '}
          <a
            href="https://www.linkedin.com/in/miquel-camprubi-bonet/"
            target="_blank"
          >
            Miquel
          </a>
          ,{' '}
          <a
            href="https://www.linkedin.com/in/david-vogenauer/"
            target="_blank"
          >
            David
          </a>
          , {t('lastName', { name: 'Simone' })}.
        </p>
        <p className="[&_a]:underline">
          {t('thanks')}{' '}
          <a target="_blank" href="https://www.linkedin.com/in/simonkaran/">
            Simon
          </a>
          ,{' '}
          <a
            target="_blank"
            href="https://www.linkedin.com/in/nathan-orester-898014247/"
          >
            Nathan
          </a>
          ,{' '}
          <a
            target="_blank"
            href="https://www.linkedin.com/in/anton-kluge-0b0aa6220/"
          >
            Anton
          </a>
          ,{' '}
          <a
            target="_blank"
            href="https://www.linkedin.com/in/paul-barbu-8391b7216/"
          >
            Paul
          </a>
          ,{' '}
          <a target="_blank" href="https://www.linkedin.com/in/etiennekoehler/">
            Etienne
          </a>
          ,{' '}
          <a target="_blank" href="https://www.linkedin.com/in/nikhil-j-roy/">
            Nikhil
          </a>
          , Mai
        </p>
        <p className="[&_a]:underline">
          {t.rich('joinTeam', {
            link: siteLink,
            email: emailLink('info@wahl.chat'),
          })}
        </p>
        <p className="[&_a]:underline">
          {t.rich('thesis', { email: emailLink('robin@wahl.chat') })}
        </p>
      </section>
    </div>
  );
}

export default AboutUs;
