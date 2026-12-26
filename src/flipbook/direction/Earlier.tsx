import { useEffect, useState } from 'react';
import { changeLines, type Version, type VersionList } from '../../versions';
import { History } from '../icons';
import { dayOf, versionTitle } from '../item/history';
import { useDoing } from '../item/useDoing';
import { useLive, useTools } from '../shell/context';
import { Button, Dialog, IconButton } from '../ui';
import { readSaid } from '../ui/failed';

export function Earlier({ kind }: { kind: 'rules' | 'product' | 'design-brief' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton label="Earlier versions" icon={History} onClick={() => setOpen(true)} />
      <Dialog open={open} title="Earlier versions" onClose={() => setOpen(false)} actions={<Button onClick={() => setOpen(false)}>Close</Button>}>
        {open && <Kept kind={kind} close={() => setOpen(false)} />}
      </Dialog>
    </>
  );
}

function Kept({ kind, close }: { kind: 'rules' | 'product' | 'design-brief'; close: () => void }) {
  const { api, live } = useTools();
  const { project } = useLive();
  const [list, setList] = useState<Version[] | null>(null);
  const [failed, setFailed] = useState('');
  const { busy, doing, back, undoStep } = useDoing(async () => {});
  useEffect(() => {
    let on = true;
    api.get<VersionList>(`versions?kind=${kind}&name=${kind}`).then(
      (got) => on && setList(got.versions),
      (e) => on && setFailed(readSaid(e)),
    );
    return () => {
      on = false;
    };
  }, [api, kind, project]);
  const restore = (v: Version) =>
    doing(v.id, async () => {
      const { step } = await api.post<{ step?: string }>('versions/restore', { kind, name: kind, id: v.id, part: 'all' });
      await live.retry();
      close();
      back(`Version ${v.n} is back`, undoStep(step), undefined, true);
    });
  if (failed) return <p>This didn’t load. {failed}</p>;
  if (!list) return <p role="status">Reading them</p>;
  if (!list.length) return <p>None yet. One is kept each time this changes.</p>;
  return (
    <ol className="fb-kept">
      {list.map((v) => (
        <li key={v.id}>
          <div>
            <b>Version {v.n}</b>
            <small>{v.live ? 'Now' : dayOf(v.at)}</small>
            <p>{changeLines(v.changes, 3).join('. ') || versionTitle(v)}</p>
          </div>
          {!v.live && <Button busy={busy === v.id} aria-disabled={Boolean(busy) || undefined} aria-label={`Go back to version ${v.n}`} onClick={() => void restore(v)}>Go back to it</Button>}
        </li>
      ))}
    </ol>
  );
}
