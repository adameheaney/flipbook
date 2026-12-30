import { useEffect, useRef, useState } from 'react';
import { DocHead } from '../direction/Heads';
import { Ellipsis, Plus, Save, Trash2 } from '../icons';
import { useDoing } from '../item/useDoing';
import { Blank } from '../shell/Blank';
import { useDoor, useTools } from '../shell/context';
import { Trouble, TryAgain } from '../shell/States';
import { Button, Dialog, Menu } from '../ui';
import { Cover } from './Cover';
import { SaveDialog } from './SaveDialog';
import { UseDialog } from './UseDialog';
import { savedLine, shortCounts, usedLine, type System } from './saved';
import { useEntered } from './useEntered';
import { useSystems } from './useSystems';

const WHAT = 'Save this project’s tokens, rules and designs under a name, and use them in your other projects.';
const PICK = 'Open one to look around in it, or use it in this project.';
const INSIDE = 'Open one to look around in it.';

type CardProps = { system: System; at: boolean; busy: string; inside: boolean; onUse: () => void; onOpen: () => void; onDelete: () => void };

function Card({ system: s, at, busy, inside, onUse, onOpen, onDelete }: CardProps) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (at) box.current?.scrollIntoView({ block: 'nearest' });
  }, [at]);
  const used = usedLine(s.usedHere);
  if (s.broken) {
    return (
      <article ref={box} className="fb-system" data-at={at || undefined} aria-label={s.name}>
        <div className="fb-system-about">
          <h2>{s.name}</h2>
          <p className="fb-bad">It can’t be read. {s.broken}</p>
          {!s.open && <div className="fb-doc-do"><Button icon={Trash2} look="danger" aria-label={`Delete ${s.name}`} onClick={onDelete}>Delete</Button></div>}
        </div>
      </article>
    );
  }
  return (
    <article ref={box} className="fb-system" data-at={at || undefined} data-opening={busy === `open ${s.id}` || undefined} aria-label={s.name}>
      <Cover system={s} />
      <div className="fb-system-about">
        <h2>
          <button type="button" aria-label={`Open ${s.name}`} aria-busy={busy === `open ${s.id}` || undefined} onClick={onOpen}>{s.name}</button>
        </h2>
        <p>{shortCounts(s)}</p>
        <small title={s.from?.path}>{s.open ? 'You’re inside this one' : used || savedLine(s)}</small>
        {!s.open && !inside && (
          <div className="fb-doc-do">
            <Button icon={Plus} aria-label={`Use in this project: ${s.name}`} onClick={onUse}>Use in this project</Button>
          </div>
        )}
        {!s.open && (
          <div className="fb-system-more">
            <Menu label={`More for ${s.name}`} icon={Ellipsis} end items={[{ id: 'delete', label: 'Delete', icon: Trash2, danger: true, run: onDelete }]} />
          </div>
        )}
      </div>
    </article>
  );
}

export function SavedPage({ at }: { at: string }) {
  const { api, live, toasts } = useTools();
  const { data, error, load } = useSystems();
  const { inside, busy: entering, enter } = useEntered();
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
          <DocHead title="Saved design systems" line={!systems.length ? WHAT : inside ? INSIDE : PICK}>{!inside && save}</DocHead>
          {data ? (
            <div className="fb-systems">
              {systems.map((s) => <Card key={s.id} system={s} at={at === s.id} busy={entering} inside={Boolean(inside)} onUse={() => setUsing(s)} onOpen={() => enter(s)} onDelete={() => setGoing(s)} />)}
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
