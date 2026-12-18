/** The language an answer is written in, read off its text: the chat
 * answers in the language of the question, whatever the UI's. */
export type AnswerLanguage = 'de' | 'en' | 'pl' | 'tr' | 'uk' | 'ar';

// Common words only one of the languages uses.
const WORDS: Record<'de' | 'en' | 'pl' | 'tr', Set<string>> = {
  de: new Set(
    'der das den dem des ein eine einen und oder nicht ist sind wird wurde wurden hat haben mit von zu zum zur auf aus bei nach für gegen über sich auch noch dass weil wenn'.split(
      ' ',
    ),
  ),
  en: new Set(
    'the a and or not is are was were has have had with of to from at by for against about its also still that because if this these which'.split(
      ' ',
    ),
  ),
  pl: new Set(
    'i w nie się na że do jest są jak po dla przez oraz czy także został została zostały który która które ale'.split(
      ' ',
    ),
  ),
  tr: new Set(
    've bir bu için ile olarak daha çok gibi ama değil olan oldu ise kadar karşı göre ancak'.split(
      ' ',
    ),
  ),
};

// Ukrainian is the one Cyrillic language the chat answers in, Arabic the one
// in Arabic script; a share of letters, so a quoted name does not decide.
const CYRILLIC = /\p{Script=Cyrillic}/gu;
const ARABIC = /\p{Script=Arabic}/gu;
const LETTER = /\p{L}/gu;

export function answerLanguage(text: string): AnswerLanguage {
  const letters = text.match(LETTER)?.length ?? 0;
  if (letters > 0) {
    if ((text.match(ARABIC)?.length ?? 0) / letters > 0.3) return 'ar';
    if ((text.match(CYRILLIC)?.length ?? 0) / letters > 0.3) return 'uk';
  }
  const counts = { de: 0, en: 0, pl: 0, tr: 0 };
  for (const word of text.toLowerCase().match(/\p{L}+/gu) ?? []) {
    for (const language of ['de', 'en', 'pl', 'tr'] as const) {
      if (WORDS[language].has(word)) counts[language]++;
    }
  }
  let best: AnswerLanguage = 'de';
  for (const language of ['en', 'pl', 'tr'] as const) {
    if (counts[language] > counts[best as keyof typeof counts]) best = language;
  }
  return best;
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
  pl: {
    summary: 'W skrócie',
    backToSummary: 'Wróć do „W skrócie”',
    related: 'Powiązane w Bundestagu',
  },
  tr: {
    summary: 'Kısaca',
    backToSummary: '“Kısaca” bölümüne dön',
    related: 'Bundestag’da ilgili konular',
  },
  uk: {
    summary: 'Коротко',
    backToSummary: 'Назад до «Коротко»',
    related: 'Пов’язане в Бундестазі',
  },
  ar: {
    summary: 'باختصار',
    backToSummary: 'العودة إلى «باختصار»',
    related: 'ذو صلة في البوندستاغ',
  },
};
