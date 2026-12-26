import { useEffect, useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { addSection, insertSection, removeSection, replaceSection, splitSections } from '../../productSections';
import { Pencil, Plus, Trash2 } from '../icons';
import { useDoing } from '../item/useDoing';
import { addressOf, placeOf } from '../shell/address';
import { useLive, useTools } from '../shell/context';
import { go } from '../shell/useAddress';
import { Button, Field, IconButton, TextLink } from '../ui';
import { DOCS, bare, editing, leadsToTokens, partsOf, placeFor, titleIn, withTitle, type DocId, type Edit, type Part } from './parts';
import { atEnd } from './atEnd';
import { Changed } from './Changed';
import { Earlier } from './Earlier';
import { DocHead } from './Heads';
import { useDraft } from './useDraft';
import { Words } from './Words';
import { writeOver } from './writeOver';
import { ForAgent, useToAgent } from '../shell/ForAgent';

const TokensLine = () => <p className="fb-doc-aside">The exact colors, type and corners are in <TextLink href={addressOf(placeOf('system', { tab: 'tokens' }))}>System, Tokens</TextLink>.</p>;
const quoted = (heading: string) => heading.trim() || 'The opening text';

export function DocPage({ id, onList }: { id: DocId; onList?: () => void }) {
  const tools = useTools();
  const { toasts } = tools;
  const { project } = useLive();
  const toAgent = useToAgent();
  const doc = DOCS[id];
  const text = project![doc.field] || '';
  const parts = partsOf(text, id);
  const { draft: edit, now: current, set: setEdit, bring } = useDraft<Edit>(id);
  const page = useRef<HTMLElement>(null);
  const focusTo = useRef<string | null>(null);
  const { busy, doing, back, undoStep } = useDoing(async () => {});
  useEffect(() => {
    if (focusTo.current === null || edit) return;
    const all = [...(page.current?.querySelectorAll<HTMLElement>('[data-part]') ?? [])];
    (all.find((b) => b.dataset.part === focusTo.current) ?? all[0])?.focus();
    focusTo.current = null;
  });
  const now = edit && editing(text, edit);
  const isOpen = (p: Part) => Boolean(edit && (edit.base ? now!.at >= 0 && now!.at === p.index : edit.asked && p.index < 0 && p.heading === edit.heading));
  const loose = Boolean(edit && !parts.some(isOpen));

  const start = (p: Part | null) => {
    const base = p && p.index >= 0 ? splitSections(text)[p.index] : null;
    setEdit({ base, near: p?.index ?? -1, heading: p?.heading ?? '', body: p?.body ?? '', asked: Boolean(p && p.index < 0) });
  };
  const leave = (heading: string) => {
    focusTo.current = heading;
    setEdit(null);
  };
  const undoTo = (was: Edit, put = bring) => ({ label: 'Undo', run: () => { put(was); go(placeOf('direction', { tab: id })); } });
  const dropped = (was: Edit) => {
    const typed = was.base ? was.heading !== was.base.heading || was.body !== (was.base.heading ? was.base.body : bare(was.base.body)) : was.body.trim() || (!was.asked && was.heading.trim());
    leave(was.base?.heading ?? was.heading);
    if (typed) toasts.show({ text: 'Left it as it was', action: undoTo(was) });
  };
  const write = async (was: Edit, make: (file: string) => string | null, told: string, heading: string) => {
    const written = await writeOver(tools, doc.path, doc.field, make);
    if (!written) return;
    if (current() === was) leave(heading);
    if (written.step) back(told, undoStep(written.step), undefined, true);
  };
  const save = (was: Edit, mine = false) =>
    doing('save', () =>
      write(
        was,
        (file) => {
          const { at, changed } = editing(file, was);
          if (changed && !mine) return null;
          const next = withTitle(file, was);
          if (at >= 0) return replaceSection(file, at, next);
          return was.base ? addSection(file, next) : insertSection(file, was.asked ? placeFor(partsOf(file, id), was.heading) : -1, next);
        },
        `Saved in ${doc.file}`,
        was.heading.trim(),
      ),
    );
  const remove = (was: Edit) =>
    doing('remove', () =>
      write(
        was,
        (file) => {
          const { at, changed } = editing(file, was);
          return changed ? null : removeSection(file, at);
        },
        `Deleted “${quoted(was.base!.heading)}”`,
        '',
      ),
    );

  const editor = (key: string) => (
    <Editor
      key={key}
      edit={edit!}
      aside={leadsToTokens(id, edit!.base?.heading ?? (edit!.asked ? edit!.heading : '')) && <TokensLine />}
      changed={!now!.changed ? '' : now!.at < 0 ? 'gone' : 'changed'}
      needsHeading={edit!.base ? Boolean(edit!.base.heading) : parts.some((p) => p.index >= 0)}
      busy={busy}
      set={setEdit}
      save={(mine) => void save(edit!, mine)}
      cancel={() => dropped(edit!)}
      remove={edit!.base && !(titleIn(text) && !edit!.base.heading) ? () => void remove(edit!) : undefined}
      takeTheirs={() => {
        const mine = edit!;
        const theirs = now!.at < 0 ? undefined : parts.find((p) => p.index === now!.at);
        if (theirs) start(theirs);
        else leave('');
        toasts.show({ text: 'Yours is put aside', action: undoTo(mine, setEdit) });
      }}
    />
  );
  const interview = `Use Flipbook: interview me about ${doc.about}, one question at a time. Then write ${doc.file} from my answers.`;
  return (
    <article ref={page} className="fb-doc" data-ground="panel">
      <DocHead title={titleIn(text) || doc.title} line={`${doc.file}. Your agent reads this before every round.`} onList={onList}>
        <Earlier key={id} kind={id === 'product' ? 'product' : 'design-brief'} />
        {parts.some((p) => p.index < 0) && <ForAgent look="main" onClick={() => void toAgent(interview)}>Have your agent interview you</ForAgent>}
      </DocHead>
      {parts.map((p, i) => {
        if (isOpen(p)) return editor(`${p.index}/${p.heading}`);
        const name = quoted(p.heading);
        const aside = leadsToTokens(id, p.heading) && <TokensLine />;
        const opens = !p.body && !edit;
        return (
          <section key={`${i}/${p.heading}`}>
            {p.heading ? <h2 data-opens={opens || undefined} onClick={opens ? () => start(p) : undefined}>{p.heading}</h2> : <span />}
            {p.body ? (
              <div className="fb-doc-text">
                <Words text={p.body} />
                <IconButton label={`Edit ${name}`} icon={Pencil} data-part={p.heading} disabled={Boolean(edit)} onClick={() => start(p)} />
                {aside}
              </div>
            ) : (
              <div className="fb-doc-empty">
                <button type="button" className="fb-ask" data-part={p.heading} disabled={Boolean(edit)} onClick={() => start(p)}>{p.ask}</button>
                {aside}
              </div>
            )}
          </section>
        );
      })}
      {loose && editor('loose')}
      {!edit && (
        <footer>
          <Button icon={Plus} onClick={() => start(null)}>Add a part</Button>
        </footer>
      )}
    </article>
  );
}

type EditorProps = { edit: Edit; aside: ReactNode; changed: '' | 'changed' | 'gone'; needsHeading: boolean; busy: string; set: (e: Edit) => void; save: (mine?: boolean) => void; cancel: () => void; remove?: () => void; takeTheirs: () => void };

function Editor({ edit, aside, changed, needsHeading, busy, set, save, cancel, remove, takeTheirs }: EditorProps) {
  const first = useRef<HTMLTextAreaElement | HTMLInputElement>(null);
  useEffect(() => atEnd(first.current), [edit.base]);
  const fixed = edit.asked || Boolean(edit.base && !edit.base.heading);
  const ready = (edit.heading.trim() || !needsHeading) && (edit.body.trim() || (edit.base && edit.heading.trim()));
  const keys = (e: KeyboardEvent) => {
    if (busy) return;
    if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      e.stopPropagation();
      cancel();
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (ready && !changed) save();
    }
  };
  const newOne = !edit.base && !edit.asked;
  return (
    <section onKeyDown={keys} data-editing="">
      {fixed ? edit.heading ? <h2>{edit.heading}</h2> : <span /> : <Field ref={newOne ? first : undefined} label="Heading" value={edit.heading} onChange={(heading) => set({ ...edit, heading })} placeholder="How it speaks" maxLength={80} readOnly={Boolean(busy)} />}
      <div>
        <Field ref={newOne ? undefined : first} label={fixed ? quoted(edit.heading) : 'What it says'} rows={Math.min(16, Math.max(5, edit.body.split('\n').length + 1))} value={edit.body} onChange={(body) => set({ ...edit, body })} readOnly={Boolean(busy)} />
        {aside}
        {changed && <Changed what="part" how={changed} />}
        <div className="fb-doc-do">
          {changed ? (
            <>
              <Button look="main" busy={busy === 'save'} onClick={() => save(true)}>Keep mine</Button>
              <Button aria-disabled={Boolean(busy) || undefined} onClick={takeTheirs}>{changed === 'gone' ? 'Let it go' : 'Take the new one'}</Button>
            </>
          ) : (
            <Button look="main" busy={busy === 'save'} disabled={!ready} onClick={() => save()}>Save</Button>
          )}
          <Button aria-disabled={Boolean(busy) || undefined} onClick={cancel}>Cancel</Button>
          {remove && !changed && <Button look="danger" icon={Trash2} busy={busy === 'remove'} onClick={remove}>Delete part</Button>}
        </div>
      </div>
    </section>
  );
}
