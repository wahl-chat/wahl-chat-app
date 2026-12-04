/** The language an answer is written in, read off its text: the chat
 * answers in the language of the question, whatever the UI's. */
export type AnswerLanguage = 'de' | 'en';

// Common words only one of the two languages uses.
const GERMAN = new Set(
  'der das den dem des ein eine einen und oder nicht ist sind wird wurde wurden hat haben mit von zu zum zur auf aus bei nach für gegen über sich auch noch dass weil wenn'.split(
    ' ',
  ),
);
const ENGLISH = new Set(
  'the a and or not is are was were has have had with of to from at by for against about its also still that because if this these which'.split(
    ' ',
  ),
);

export function answerLanguage(text: string): AnswerLanguage {
  let german = 0;
  let english = 0;
  for (const word of text.toLowerCase().match(/[a-zäöüß]+/g) ?? []) {
    if (GERMAN.has(word)) german++;
    else if (ENGLISH.has(word)) english++;
  }
  return english > german ? 'en' : 'de';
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
