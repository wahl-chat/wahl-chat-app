import { useTranslations } from 'next-intl';
import VoteDot from './vote-dot';

type Props = {
  /** Rings while the player's tips are on the chamber, filled dots after. */
  kind: 'guess' | 'votes';
  unaffiliated: number;
};

const GUESSES = [
  { kind: 'yes', key: 'legend.tipYes' },
  { kind: 'no', key: 'legend.tipNo' },
  { kind: 'abstain', key: 'legend.tipAbstain' },
] as const;

const VOTES = [
  { kind: 'yes', key: 'answers.yes' },
  { kind: 'no', key: 'answers.no' },
  { kind: 'abstain', key: 'answers.abstain' },
  { kind: 'absent', key: 'answers.absent' },
] as const;

/** The key under the chamber: colour never works without its word. */
function ChamberLegend({ kind, unaffiliated }: Props) {
  const t = useTranslations('stimmts');
  const items =
    kind === 'guess'
      ? GUESSES
      : unaffiliated > 0
        ? [
            ...VOTES,
            { kind: 'unaffiliated', key: 'legend.unaffiliated' } as const,
          ]
        : VOTES;
  return (
    <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-[var(--daily-muted)]">
      {items.map((item) => (
        <li key={item.key} className="inline-flex items-center gap-1.5">
          <VoteDot kind={item.kind} ring={kind === 'guess'} />
          {t(item.key)}
        </li>
      ))}
    </ul>
  );
}

export default ChamberLegend;
