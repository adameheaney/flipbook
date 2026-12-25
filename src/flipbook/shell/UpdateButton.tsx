import { useRef, useState } from 'react';
import { Download, ExternalLink } from '../icons';
import { Button, Dialog } from '../ui';
import { useTools } from './context';
import { askUpdate, megabytes, nextStep, type Update } from './update';

export function UpdateButton({ update }: { update: Update }) {
  const { toasts } = useTools();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState('');
  const [problem, setProblem] = useState('');
  const seen = useRef(false);
  const { version, notes } = update;
  const show = (is: boolean) => {
    seen.current = is;
    setOpen(is);
  };
  const doing = async (fn: () => Promise<void>) => {
    setBusy(true);
    setProblem('');
    try {
      await fn();
    } catch (e) {
      const text = e instanceof TypeError ? 'Flipbook didn’t answer.' : e instanceof Error ? e.message : String(e);
      setProblem(text);
      if (!seen.current) toasts.show({ text, bad: true });
    } finally {
      setBusy(false);
    }
  };
  const load = () =>
    doing(async () => {
      await askUpdate();
      setReady(version);
      if (!seen.current) toasts.show({ text: `Flipbook ${version} is downloaded and checked`, stays: true, action: { label: 'Install it', run: () => show(true) } });
    });
  const install = () =>
    doing(async () => {
      try {
        const platform = await askUpdate(true);
        show(false);
        toasts.show({ text: nextStep(platform), stays: true });
      } catch (e) {
        setReady('');
        throw e;
      }
    });
  return (
    <>
      <button type="button" className="fb-bar-update" onClick={() => show(true)}>
        <Download aria-hidden />
        Update to {version}
      </button>
      <Dialog
        open={open}
        title={`Update to ${version}`}
        onClose={() => show(false)}
        actions={
          <>
            <Button onClick={() => show(false)}>{busy ? 'Hide' : 'Not now'}</Button>
            {ready === version ? (
              <Button look="main" icon={ExternalLink} busy={busy} onClick={() => void install()}>Open the installer</Button>
            ) : (
              <Button look="main" icon={Download} busy={busy} onClick={() => void load()}>{busy ? 'Downloading' : `Download ${megabytes(update.size)}`}</Button>
            )}
          </>
        }
      >
        {notes && (
          <div className="fb-update-notes" tabIndex={0} role="region" aria-label="What’s new">
            <p>{notes.about}</p>
            {notes.groups.map((g) => (
              <section key={g.title}>
                <h3>{g.title}</h3>
                <ul>{g.items.map((x) => <li key={x}>{x}</li>)}</ul>
              </section>
            ))}
          </div>
        )}
        <p>Your designs stay. Flipbook checks that the download is the one its maker signed.</p>
        {problem && <p role="alert">{problem}</p>}
      </Dialog>
    </>
  );
}
