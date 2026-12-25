import { useState } from 'react';
import type { Artifact, ExampleDef, Spec } from '../../types';
import { Pencil, Trash2 } from '../icons';
import { useTools } from '../shell/context';
import { spoken } from '../shell/places';
import { Button, Dialog, Field, IconButton, Segments } from '../ui';
import { Fold } from './Fold';
import { addExample, dropExample, editExample, wordsOf, type Words } from './play';
import { useDoing } from './useDoing';

const NEW: Words = { label: '', kind: 'use', when: '', notFor: '', wording: '' };

function WordsDialog({ title, start, part, busy, onSave, onClose }: { title: string; start: Words; part: boolean; busy: boolean; onSave: (words: Words) => void; onClose: () => void }) {
  const [words, setWords] = useState(start);
  const [error, setError] = useState('');
  const put = (change: Partial<Words>) => {
    setError('');
    setWords((w) => ({ ...w, ...change }));
  };
  const save = () => (words.label.trim() ? onSave(words) : setError('Give it a name.'));
  return (
    <Dialog open title={title} onClose={() => !busy && onClose()} actions={
      <>
        <Button onClick={onClose}>Cancel</Button>
        <Button look="main" busy={busy} onClick={save}>Save</Button>
      </>
    }>
      <Field label="Name" value={words.label} error={error} maxLength={60} onEnter={save} onChange={(label) => put({ label })} />
      <Segments label="What it shows" value={words.kind} onChange={(kind) => put({ kind })} options={[{ id: 'use', label: 'Use case' }, { id: 'edge', label: 'Edge case' }]} />
      <Field label={part ? 'Use it for' : 'What it shows'} rows={2} maxLength={400} value={words.when} onChange={(when) => put({ when })} />
      {part && <Field label="Not for" rows={2} maxLength={400} value={words.notFor} onChange={(notFor) => put({ notFor })} />}
      {part && <Field label="Wording" rows={2} maxLength={400} value={words.wording} onChange={(wording) => put({ wording })} />}
    </Dialog>
  );
}

function useExamples(artifact: Artifact, again: () => Promise<void>) {
  const { api, live } = useTools();
  const { kind, name } = artifact;
  const work = useDoing(again);
  const fresh = () => live.get().project?.artifacts.find((a) => a.kind === kind && a.name === name)?.spec ?? artifact.spec;
  const put = async (make: (spec: Spec) => ExampleDef[], said: string) => {
    const send = (spec: Spec) => api.put<{ step?: string }>('spec', { kind, name, spec: { examples: make(spec) }, was: spec.examples ?? [] });
    const had = fresh();
    const { step } = await send(had).catch(async (e) => {
      await live.retry();
      const now = fresh();
      if (JSON.stringify(now.examples ?? []) === JSON.stringify(had.examples ?? [])) throw e;
      return send(now);
    });
    await live.retry();
    work.back(said, work.undoStep(step));
  };
  return { ...work, put };
}

export function SaveExample({ artifact, props, tryWith, again }: { artifact: Artifact; props: () => Record<string, unknown>; tryWith: (id: string) => void; again: () => Promise<void> }) {
  const { busy, doing, put } = useExamples(artifact, again);
  const [open, setOpen] = useState(false);
  const save = (words: Words) =>
    doing('save', async () => {
      const saved = props();
      let id = '';
      await put((spec) => {
        const next = addExample(spec, words, saved);
        id = next.id;
        return next.examples;
      }, `Saved ${words.label.trim()}`);
      setOpen(false);
      tryWith(id);
    });
  return (
    <>
      <Button onClick={() => setOpen(true)}>Save as example</Button>
      {open && <WordsDialog title="Save as example" start={NEW} part={artifact.kind === 'component'} busy={busy === 'save'} onSave={save} onClose={() => setOpen(false)} />}
    </>
  );
}

export function ExampleTools({ artifact, example, again }: { artifact: Artifact; example: string; again: () => Promise<void> }) {
  const { busy, doing, put } = useExamples(artifact, again);
  const [open, setOpen] = useState<Words | null>(null);
  const it = artifact.spec.examples?.find((e) => e?.id === example);
  if (!it) return null;
  const label = it.label || spoken(it.id);
  const edit = (words: Words) =>
    doing('edit', async () => {
      await put((spec) => editExample(spec, it.id, words, open!), `Changed ${words.label.trim()}`);
      setOpen(null);
    });
  const remove = () => doing('remove', () => put((spec) => dropExample(spec, it.id), `Deleted the example ${label}`));
  return (
    <Fold id="example" title="This example" note={label}>
      <div className="fb-example-tools">
        <b>{label}</b>
        <IconButton label={`Edit ${label}`} icon={Pencil} onClick={() => setOpen(wordsOf(it))} />
        <IconButton label={`Delete the example ${label}`} icon={Trash2} aria-disabled={busy === 'remove' || undefined} onClick={remove} />
      </div>
      {open && <WordsDialog key={it.id} title={`Edit ${label}`} start={open} part={artifact.kind === 'component'} busy={busy === 'edit'} onSave={edit} onClose={() => setOpen(null)} />}
    </Fold>
  );
}
