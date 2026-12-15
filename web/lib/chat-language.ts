/** The language of the chat's own labels on an answer ("In short"). They
 * are part of the page, so they follow the site's language even when the
 * answer follows the question's. */
export type AnswerLanguage = 'de' | 'en';

export function answerLanguage(locale: string): AnswerLanguage {
  return locale === 'en' ? 'en' : 'de';
}

export const ANSWER_LABELS: Record<
  AnswerLanguage,
  { summary: string; backToSummary: string; related: string }
> = {
  de: {
    summary: 'Kurz gesagt',
    backToSummary: 'Zurück zu Kurz gesagt',
    related: 'Passt dazu im Bundestag',
  },
  en: {
    summary: 'In short',
    backToSummary: 'Back to In short',
    related: 'Related in the Bundestag',
  },
};
