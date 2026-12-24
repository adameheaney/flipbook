import { useMemo, useState } from 'react';
import { tokenIndex, wholeBuckets } from '../../tokenRowView';
import { nextAmount, nextKey, prefixOf } from '../../tokenSuggest';
import type { Token } from '../../types';
import { KINDS, bucketFor, checkName, kindInfo, type NewKind } from '../../newToken';
import { roleOf } from '../../../server/tokenRoles.js';
import { Plus } from '../icons';
import { Button, Chip, Dialog, Field, SearchField } from '../ui';
import { niceName, type SheetId } from './sheets';
import { couldFollow, describeToken, renameToken, setValue, wrongWith } from './edits';
import { Face } from './Face';
import { sayValue, supports } from './paint';
import type { Edits } from './useEdits';

const START: Record<NewKind, string> = { color: '#808080', space: '16px', radius: '8px', fontFamily: 'system-ui, sans-serif', fontSize: '1rem', fontWeight: '600', tracking: '0.02em', duration: '200ms', easing: 'cubic-bezier(0.2, 0, 0, 1)', shadow: '0 2px 8px #00000033', ratio: '1', size: '16px', other: '' };
const FIRST: Record<SheetId, NewKind> = { color: 'color', type: 'fontSize', space: 'space', motion: 'duration', other: 'color' };

function startFor(kind: NewKind, flat: Token[]) {
  const buckets = wholeBuckets(flat.filter((t) => !roleOf(t.path))).map(({ group, bucket }) => ({ group, sub: bucket.key, label: bucket.label, tokens: bucket.tokens, ramp: bucket.ramp }));
  const b = bucketFor(kind, buckets);
  const amount = ['space', 'radius', 'fontSize', 'duration'].includes(kind) ? nextAmount(b.tokens.map((t) => t.value)) : null;
  const prefix = b.group ? prefixOf(b.group, b.sub) : kind;
  return { name: `${prefix}.${nextKey(b.tokens.map((t) => t.path.slice(t.path.lastIndexOf('.') + 1)))}`, value: amount ? `${amount.n}${amount.unit}` : START[kind] };
}

export function AddToken({ sheet, flat, edits, onClose, added }: { sheet: SheetId; flat: Token[]; edits: Edits; onClose: () => void; added: (path: string) => void }) {
  const [kind, setKind] = useState<NewKind>(FIRST[sheet]);
  const [form, setForm] = useState(() => startFor(FIRST[sheet], flat));
  const [wrong, setWrong] = useState({ name: '', value: '' });
  const [busy, setBusy] = useState(false);
  const index = useMemo(() => tokenIndex(flat), [flat]);
  const choose = (k: NewKind) => {
    setKind(k);
    setForm(startFor(k, flat));
    setWrong({ name: '', value: '' });
  };
  const typeOf = (path: string) => roleOf(path)?.type ?? kindInfo(kind).type;
  const type = typeOf(form.name.trim());
  const add = async () => {
    if (busy) return;
    const named = checkName('', form.name, index.byPath);
    const same = !named.error && flat.some((t) => t.name === named.path.replaceAll('.', '-'));
    const draft = { path: named.path, type: typeOf(named.path), mode: 'light' as const, value: form.value.trim() };
    const errors = { name: same ? `You already have ${named.path}.` : named.error, value: wrongWith(flat, draft, supports) };
    setWrong(errors);
    if (errors.name || errors.value) return;
    setBusy(true);
    const from = window.location.hash;
    const failed = await edits.change({ make: (raw) => setValue(raw, draft), note: `added ${draft.path}`, text: `Added ${niceName(draft.path)}`, paths: [draft.path] });
    setBusy(false);
    if (failed) return setWrong({ name: '', value: failed });
    onClose();
    if (window.location.hash === from) added(draft.path);
  };
  return (
    <Dialog open title="Add a token" onClose={onClose} actions={
      <>
        <Button onClick={onClose}>Cancel</Button>
        <Button look="main" icon={Plus} busy={busy} onClick={add}>Add</Button>
      </>
    }>
      <div className="fb-chips" role="group" aria-label="What kind">
        {KINDS.map((k) => <Chip key={k.id} on={k.id === kind} onClick={() => choose(k.id)}>{k.label}</Chip>)}
      </div>
      <Field label="Name" value={form.name} spellCheck={false} error={wrong.name} help="Small words with dots between them. Designs ask for it by this name." onChange={(name) => setForm({ ...form, name })} onEnter={add} />
      <Field label="Value" value={form.value} spellCheck={false} error={wrong.value} onChange={(value) => setForm({ ...form, value })} onEnter={add} />
      {!wrong.value && form.value && <Face path={form.name || kind} type={type} light={index.resolve(form.value)} dark={index.resolveDark(form.value)} />}
    </Dialog>
  );
}

export function RenameToken({ token, flat, edits, onClose, renamed }: { token: Token; flat: Token[]; edits: Edits; onClose: () => void; renamed: (path: string) => void }) {
  const [name, setName] = useState(token.path);
  const [about, setAbout] = useState(token.description);
  const [base] = useState(flat);
  const [wrong, setWrong] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy) return;
    const moved = name.trim() !== token.path;
    const to = moved ? name.trim().toLowerCase() : token.path;
    const told = about.trim() !== token.description.trim();
    if (!moved && !told) return onClose();
    const others = flat.filter((t) => t.path !== token.path);
    const named = moved ? checkName('', to, tokenIndex(others).byPath) : { path: to, error: '' };
    const same = others.some((t) => t.name === named.path.replaceAll('.', '-'));
    if (named.error || same) return setWrong(named.error || `You already have ${named.path}.`);
    setBusy(true);
    const from = window.location.hash;
    const failed = await edits.change({
      make: (raw) => {
        const next = renameToken(raw, token.path, named.path);
        return told ? describeToken(next, named.path, about) : next;
      },
      note: moved ? `renamed ${token.path} to ${named.path}` : `${token.path}: description`,
      text: moved ? `${niceName(token.path)} is called ${niceName(named.path)} now` : `Saved what ${niceName(token.path)} is for`,
      paths: [token.path, named.path],
      base,
      undone: () => renamed(token.path),
    });
    setBusy(false);
    if (failed) return setWrong(failed);
    onClose();
    if (window.location.hash === from) renamed(named.path);
  };
  return (
    <Dialog open title={`Rename ${niceName(token.path)}`} onClose={onClose} actions={
      <>
        <Button onClick={onClose}>Cancel</Button>
        <Button look="main" busy={busy} onClick={save}>Save</Button>
      </>
    }>
      <Field label="Name" value={name} spellCheck={false} error={wrong} help="Small words with dots between them. What follows it keeps following it." onChange={(v) => { setName(v); setWrong(''); }} onEnter={save} />
      <Field label="What it’s for" rows={2} value={about} onChange={setAbout} />
    </Dialog>
  );
}

export function FollowToken({ path, type, flat, onClose, follow }: { path: string; type: string; flat: Token[]; onClose: () => void; follow: (to: string) => void }) {
  const [q, setQ] = useState('');
  const index = useMemo(() => tokenIndex(flat), [flat]);
  const could = useMemo(() => couldFollow(flat, path, type), [flat, path, type]);
  const words = q.trim().toLowerCase();
  const list = could.filter((t) => !words || `${niceName(t.path)} ${t.path} ${index.resolve(t.value)}`.toLowerCase().includes(words));
  return (
    <Dialog open title={`What should ${niceName(path)} follow?`} onClose={onClose} actions={<Button onClick={onClose}>Cancel</Button>}>
      <SearchField label="Find a token" value={q} onChange={setQ} />
      <div className="fb-follow" role="group" aria-label="Tokens">
        {list.map((t) => {
          const light = index.resolve(t.value);
          return (
            <button key={t.path} type="button" className="fb-token" onClick={() => follow(t.path)}>
              <Face path={t.path} type={t.type} light={light} dark={index.resolveDark(t.dark ?? t.value)} />
              <b>{niceName(t.path)}</b>
              <span>{sayValue(t.type, light)}</span>
            </button>
          );
        })}
        {!list.length && <p>{could.length ? 'Nothing by that name.' : 'There is no other token of this kind.'}</p>}
      </div>
    </Dialog>
  );
}
