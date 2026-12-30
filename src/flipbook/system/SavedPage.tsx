import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { DocHead } from '../direction/Heads';
import { ArrowLeft, FolderOpen, Plus, Save, Trash2 } from '../icons';
import { useDoing } from '../item/useDoing';
import { useSpaces } from '../setup/useSetup';
import { Blank } from '../shell/Blank';
import { addressOf, placeOf } from '../shell/address';
import { useDoor, useLive, useTools } from '../shell/context';
import { shortPath, spoken } from '../shell/places';
import { Trouble, TryAgain } from '../shell/States';
import { Button, Dialog, More } from '../ui';
import { Colors } from './Colors';
import { SaveDialog } from './SaveDialog';
import { UseDialog } from './UseDialog';
import { byKind, countsLine, lastProject, listed, savedLine, usedLine, type System } from './saved';
import { useSystems } from './useSystems';

const WHAT = 'Save this project’s tokens, rules and designs under a name, and use them in your other projects.';

type CardProps = { system: System; at: boolean; busy: string; onUse: () => void; onOpen: () => void; onDelete: () => void; back: ReactNode };

function Card({ system: s, at, busy, onUse, onOpen, onDelete, back }: CardProps) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (at) box.current?.scrollIntoView({ block: 'nearest' });
  }, [at]);
  const used = usedLine(s.usedHere);
  const parts = byKind(s.items).find((g) => g.kind === 'component')?.items ?? [];
  return (
    <article ref={box} className="fb-system" data-at={at || undefined} aria-label={s.name}>
      {s.colors.length > 0 && <Colors colors={s.colors} />}
      <h2>{s.name}</h2>
      {s.broken ? (
        <p className="fb-bad">It can’t be read. {s.broken}</p>
      ) : (
        <>
          <p>{countsLine(s)}</p>
          {s.fonts.length > 0 && <p>Set in {listed(s.fonts)}</p>}
          {parts.length > 0 && <More lines={2}>{parts.map((x) => spoken(x.name)).join(', ')}</More>}
        </>
      )}
      <small>
        {savedLine(s)}
        {s.from?.path && <span title={s.from.path}>{shortPath(s.from.path, 48)}</span>}
        {used && <span>{used}</span>}
      </small>
      {s.open ? (
        <>
          <p className="fb-system-open">This is the project that is open. What you change here is saved in it.</p>
          {back}
        </>
      ) : (
        <div className="fb-doc-do">
          {!s.broken && <Button look="main" icon={Plus} aria-label={`Use in this project: ${s.name}`} onClick={onUse}>Use in this project</Button>}
          {!s.broken && <Button icon={FolderOpen} busy={busy === `open ${s.id}`} aria-label={`Look inside ${s.name}`} onClick={onOpen}>Look inside</Button>}
          <Button icon={Trash2} look="danger" aria-label={`Delete ${s.name}`} onClick={onDelete}>Delete</Button>
        </div>
      )}
    </article>
  );
}

export function SavedPage({ at }: { at: string }) {
  const { api, live, toasts } = useTools();
  const { data, error, load } = useSystems();
  const { workspace } = useLive();
  const spaces = useSpaces();
  const { busy, doing } = useDoing(load);
  const [saving, setSaving] = useState(false);
  const [using, setUsing] = useState<System | null>(null);
  const [going, setGoing] = useState<System | null>(null);
  useDoor('save-system', () => setSaving(true));
  useEffect(() => {
    const again = () => void load();
    window.addEventListener('focus', again);
    return () => window.removeEventListener('focus', again);
  }, [load]);

  const open = (s: System) =>
    doing(`open ${s.id}`, async () => {
      const tab = s.items.some((x) => x.kind === 'component') ? 'components' : 'tokens';
      const problem = await live.before(() => spaces.open(s.path), addressOf(placeOf('system', { tab })));
      if (problem) throw new Error(problem);
    });
  const last = lastProject(workspace, data?.systems ?? []);
  const back = last && (
    <Button icon={ArrowLeft} busy={busy === 'back'} onClick={() => void doing('back', async () => {
      const problem = await spaces.open(last.path!);
      if (problem) throw new Error(problem);
    })}>Back to {last.name}</Button>
  );
  const remove = (s: System) =>
    doing('delete', async () => {
      await api.post('systems/delete', { id: s.id });
      setGoing(null);
      await Promise.all([load(), live.retry()]);
      toasts.show({ text: `Deleted ${s.name}` });
    });

  const systems = data?.systems ?? [];
  const save = <Button look={systems.length ? 'plain' : 'main'} icon={Save} disabled={!data} onClick={() => setSaving(true)}>Save as a design system</Button>;
  const dialogs = (
    <>
      {saving && data && <SaveDialog systems={systems} load={load} onClose={() => setSaving(false)} />}
      {using && <UseDialog system={using} load={load} onClose={() => setUsing(null)} />}
      {going && (
        <Dialog
          open
          title={`Delete ${going.name}?`}
          onClose={() => !busy && setGoing(null)}
          actions={
            <>
              <Button aria-disabled={Boolean(busy) || undefined} onClick={() => setGoing(null)}>Cancel</Button>
              <Button look="danger" icon={Trash2} busy={busy === 'delete'} onClick={() => void remove(going)}>Delete</Button>
            </>
          }
        >
          <p>This can’t be undone. Projects that already use it keep what they have.</p>
        </Dialog>
      )}
    </>
  );
  if (!data && error) return <Trouble title="Your saved design systems didn’t load" line="Nothing was changed." said={error}><TryAgain then={load} /></Trouble>;
  const none = Boolean(data) && !systems.length;
  return (
    <>
      {none ? (
        <Blank kind="tokens" title="No saved design systems yet" line={WHAT}>{save}</Blank>
      ) : (
        <article className="fb-doc" data-ground="panel">
          <DocHead title="Saved design systems" line={WHAT}>{save}</DocHead>
          {data ? (
            <div className="fb-systems">
              {systems.map((s) => <Card key={s.id} system={s} at={at === s.id} busy={busy} onUse={() => setUsing(s)} onOpen={() => void open(s)} onDelete={() => setGoing(s)} back={back} />)}
            </div>
          ) : (
            <p role="status">Looking for your saved design systems.</p>
          )}
        </article>
      )}
      {dialogs}
    </>
  );
}
