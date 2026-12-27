import type { Artifact } from '../../types';
import { Check, Hammer, Pencil } from '../icons';
import { useLive } from '../shell/context';
import { Tooltip, type Icon } from '../ui';
import { listsStage, stageOf, type Stage } from './stage';

const ICONS: Record<Stage, Icon> = { designing: Pencil, unbuilt: Hammer, built: Check };

export function StageChip({ artifact, inList }: { artifact: Artifact; inList?: boolean }) {
  const { runs } = useLive();
  const on = stageOf(artifact, runs);
  if (!on || (inList && !listsStage(artifact.kind, on))) return null;
  const Face = ICONS[on.stage];
  const said = `${on.word}: ${on.why}`;
  return (
    <Tooltip text={said}>
      <span className="fb-stage-chip" data-stage={on.stage} role="img" aria-label={said}>
        <Face aria-hidden />
        <span>{on.word}</span>
      </span>
    </Tooltip>
  );
}
