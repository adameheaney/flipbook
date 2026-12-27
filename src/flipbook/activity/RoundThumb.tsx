import type { Artifact, Run } from '../../types';
import { shellsStamp } from '../../shells';
import { examplesOf, type Card } from '../flip/cards';
import { Thumb } from '../flip/Design';
import type { Data } from '../shell/places';
import { valuesOf, variantIn } from '../tokens/options';
import { Swatches } from '../tokens/Swatches';

export type Paper = 'light' | 'dark';

export function RoundThumb({ run, card, artifact, data, paper }: { run: Run; card: Card; artifact?: Artifact; data: Data; paper: Paper }) {
  const { artifacts, tokens } = data.project;
  if (run.kind === 'tokens' && card.state === 'ready') return <Swatches values={valuesOf(run, variantIn(run, [], card.id), tokens.flat, paper)} />;
  return <Thumb card={{ ...card, mark: `${card.mark}-${shellsStamp(artifacts, artifact)}` }} kind={run.kind === 'tokens' ? 'component' : run.kind} name={run.name} tokens={tokens.hash} example={examplesOf(artifact?.spec)[0]?.id ?? ''} paper={paper} />;
}
