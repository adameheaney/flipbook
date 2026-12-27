import { useEffect } from 'react';
import { Trash2 } from '../icons';
import { useDoing } from '../item/useDoing';
import { useTools } from '../shell/context';
import { Button, Dialog } from '../ui';
import { canClean, sizeOf, type Usage } from './lines';

const Sizes = ({ rows }: { rows: { id: string; label: string; bytes: number }[] }) => (
  <dl className="fb-sizes">
    {rows.map((r) => (
      <div key={r.id}>
        <dt>{r.label}</dt>
        <dd>{sizeOf(r.bytes)}</dd>
      </div>
    ))}
  </dl>
);

export function CleanUp({ open, usage, load, onClose }: { open: boolean; usage: Usage; load: () => Promise<void>; onClose: () => void }) {
  const { api, toasts } = useTools();
  const { busy, doing } = useDoing(load);
  const some = canClean(usage);
  useEffect(() => {
    if (open) void load();
  }, [open, load]);
  const clean = () =>
    doing('clean', async () => {
      const { freed } = await api.post<{ freed: number }>('storage/cleanup', {});
      await load();
      toasts.show({ text: `Freed ${sizeOf(freed)}` });
      onClose();
    });
  return (
    <Dialog
      open={open}
      title={some ? 'Clean up?' : 'Nothing to clean up'}
      onClose={() => !busy && onClose()}
      actions={
        <>
          <Button aria-disabled={Boolean(busy) || undefined} onClick={onClose}>{some ? 'Cancel' : 'Close'}</Button>
          {some && <Button look="danger" icon={Trash2} busy={busy === 'clean'} onClick={() => void clean()}>Clean up {sizeOf(usage.cleanup.bytes)}</Button>}
        </>
      }
    >
      <p>{some ? 'These go for good. Approved designs, their versions and anything Undo needs stay.' : 'Options you don’t pick, rounds you dismiss and the versions of designs you delete show up here once Undo doesn’t need them any more.'}</p>
      {some && <Sizes rows={usage.cleanup.items} />}
      <details className="fb-sizes-all">
        <summary>All {sizeOf(usage.total)} on this computer</summary>
        <Sizes rows={usage.categories.filter((c) => c.files > 0)} />
      </details>
    </Dialog>
  );
}
