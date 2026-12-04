import { formatDate, weekdayName } from './labels';

/** The question every status screen repeats, as the game asks it. */
export const QUESTION = 'Wie haben die Parteien im Bundestag abgestimmt?';

export const RUN_OVER_TITLE = 'Die Wahlperiode ist vorbei';

export function runOverText(count: number): string {
  return `Alle ${count} Quizze dieser Runde sind gelaufen. Weitere Quizze sind in Arbeit. Bleib dran!`;
}

export const BEFORE_LAUNCH_TITLE = 'Bald geht’s los';

export function beforeLaunchText(startsOn: string): string {
  return `Stimmt’s? startet am ${weekdayName(startsOn)}, ${formatDate(startsOn)}. Ab dann jeden Tag ein neues Quiz: ${QUESTION}`;
}
