import { useState, useSyncExternalStore } from 'react';
import type { Kept } from '../../flowSteps';
import type { Flow } from '../../types';
import { save, useSaved } from '../flip/saving';
import { fileName, lostLine } from '../flip/sharing';
import { Download, Send } from '../icons';
import { useDoing } from '../item/useDoing';
import { useTools } from '../shell/context';
import { Button, Dialog, IconButton } from '../ui';
import type { Shown } from './pages';
import { canShareFlow, flowAsk, flowNotes } from './sharing';

const none = async () => {};

type ShareFlowProps = { flow: Flow; pages: Shown[]; kept: Kept; paper: 'light' | 'dark' };

export function ShareFlow({ flow, pages, kept, paper }: ShareFlowProps) {
  const { api, credit } = useTools();
  const credited = useSyncExternalStore(credit.subscribe, credit.get);
  const { busy, doing } = useDoing(none);
  const [open, setOpen] = useState(false);
  const told = useSaved(() => setOpen(false));
  const asFile = () =>
    void doing('file', async () => {
      const { html, ...lost } = await api.post<{ html: string; missing: string[]; left: string[] }>('share', flowAsk(flow, pages, { kept, theme: paper, credit: credited }));
      told(lostLine(lost) || 'Saved. Send the file to anyone', await save(new Blob([html], { type: 'text/html' }), fileName(flow.name, 'html')));
    });
  return (
    <>
      <IconButton label="Share" icon={Send} disabled={!canShareFlow(pages)} onClick={() => setOpen(true)} />
      <Dialog open={open} title={`Share ${flow.name}`} onClose={() => !busy && setOpen(false)} actions={<Button look="main" icon={Download} busy={busy === 'file'} onClick={asFile}>Save as a file</Button>}>
        <p>The file opens in any browser. Its links open the other pages, as in Walk through.</p>
        {flowNotes(pages).map((line) => <p key={line}>{line}</p>)}
        <p>The file holds the pages’ code and what Remembers shows, with any app components, sample data and .env settings they use. Send it only to people who may see those.</p>
      </Dialog>
    </>
  );
}
