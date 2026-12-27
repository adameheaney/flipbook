import type { Kind } from '../../types';
import { versionPreviewDir, type Version } from '../../versions';
import { ForAgent, useToAgent } from '../shell/ForAgent';
import { spoken } from '../shell/places';
import { Button, Dialog } from '../ui';
import { listed } from './cards';
import { mendAsk, type VersionTrouble } from './failures';

type Part = 'all' | 'look';
type Props = { version: Version; kind: Kind; name: string; trouble: VersionTrouble; asking: '' | Part; close: () => void; use: (part: Part) => void };

export function UseAnyway({ version, kind, name, trouble: { broken, failing, whole }, asking, close, use }: Props) {
  const toAgent = useToAgent();
  return (
    <Dialog open={Boolean(asking && broken)} title={whole ? `Version ${version.n} can’t be drawn anymore` : `Part of version ${version.n} can’t be drawn anymore`} onClose={close} actions={
      <>
        <Button onClick={close}>Cancel</Button>
        <Button onClick={() => {
          close();
          use(asking || 'all');
        }}>Use it anyway</Button>
        {broken && <ForAgent look="main" onClick={() => {
          close();
          void toAgent(mendAsk(name, versionPreviewDir(kind, name, version.id), broken));
        }} />}
      </>
    }>
      <p>{failing.length ? `It stops with an error in ${listed(failing)}. ` : ''}The parts it uses have most likely changed since. If you use it anyway, {spoken(name)} {asking === 'look' ? 'may break' : 'breaks'} the same way until it is fixed or you undo it.</p>
      <p>Your agent can bring this version back so it works with today’s parts.</p>
    </Dialog>
  );
}
