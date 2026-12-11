/** The language of the chat's own labels on an answer ("In short"). The
 * general chat answers in the site's language, so the labels follow the site;
 * an answer in a language the site does not speak (the reader wrote in it)
 * keeps the labels of the page around it. */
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
