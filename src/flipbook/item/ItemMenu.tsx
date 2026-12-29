import { memo, useMemo, useState } from 'react';
import type { Artifact } from '../../types';
import { toComponentName } from '../../names';
import { GROUP_MAX, groupNames, groupOf } from '../../groups';
import { defaultShellName } from '../../shells';
import { Check, Ellipsis, Folder, Pencil, Trash2 } from '../icons';
import { addressOf, itemPlace, placeOf, type Place } from '../shell/address';
import { freeAsk } from '../shell/asks';
import { useLive, useTools } from '../shell/context';
import { spoken } from '../shell/places';
import { go } from '../shell/useAddress';
import { undoSaid } from '../shell/undoing';
import { Button, Chip, Dialog, Field, Menu, TextLink, ruled, type MenuItem } from '../ui';
import { usersOf } from './play';
import { useDoing } from './useDoing';
import { ForAgent, useToAgent } from '../shell/ForAgent';

const NOUNS = { page: 'scene', component: 'component', shell: 'app shell' };

const Users = memo(function Users({ users }: { users: Artifact[] }) {
  return (
    <ul className="fb-links">
      {users.map((a) => (
        <li key={`${a.kind}/${a.name}`}>
          <TextLink href={addressOf(itemPlace(a.kind, a.name)!)}>{spoken(a.name)}</TextLink>
        </li>
      ))}
    </ul>
  );
});

export function ItemMenu({ artifact, place, again, first, last }: { artifact: Artifact; place: Place; again: () => Promise<void>; first: MenuItem[]; last: MenuItem[] }) {
  const { api, live } = useTools();
  const { project } = useLive();
  const toAgent = useToAgent();
  const { kind, name } = artifact;
  const noun = NOUNS[kind];
  const { busy, doing, back, undoStep } = useDoing(again);
  const [open, setOpen] = useState<'' | 'rename' | 'group' | 'delete'>('');
  const [next, setNext] = useState('');
  const [error, setError] = useState('');
  const clean = toComponentName(next);
  const artifacts = project!.artifacts;
  const group = groupOf(artifact);
  const groups = groupNames(artifacts.filter((a) => a.kind === kind));
  const users = useMemo(() => usersOf(artifact, artifacts), [artifact, artifacts]);
  const others = kind === 'shell' && defaultShellName(artifacts) !== name;
  const show = (what: 'rename' | 'group' | 'delete') => {
    setNext(what === 'group' ? group : spoken(name));
    setError('');
    setOpen(what);
  };
  const close = () => !busy && setOpen('');
  const attempt = (what: string, act: () => Promise<void>) =>
    doing(what, async () => {
      try {
        await act();
      } catch (e) {
        setError(undoSaid(e));
      }
    });
  const rename = () => {
    if (!clean) return setError('Use at least one letter.');
    if (clean === name || clean.toLowerCase() === name.toLowerCase()) return setOpen('');
    if (artifacts.some((a) => a.name.toLowerCase() === clean.toLowerCase())) return setError(`${spoken(clean)} already exists.`);
    void attempt('rename', async () => {
      const from = window.location.hash;
      const { step } = await api.post<{ step?: string }>('artifact/rename', { kind, name, to: clean });
      await live.retry();
      const moves = place.room !== 'activity' && window.location.hash === from;
      if (moves) go({ ...place, item: clean }, { replace: true });
      setOpen('');
      await again();
      back(`Renamed to ${spoken(clean)}`, undoStep(step), () => moves && go({ ...place, item: name }, { replace: true }));
    });
  };
  const move = (to: string) => {
    if (!to && !group) return setError('Type a name for the group.');
    if (to === group) return setOpen('');
    void attempt('group', async () => {
      const { step } = await api.post<{ step?: string }>('group', { kind, name, group: to });
      await live.retry();
      setOpen('');
      back(to ? `${spoken(name)} is in ${to} now` : `${spoken(name)} is in no group now`, undoStep(step));
    });
  };
  const makeDefault = () =>
    void doing('default', async () => {
      const { step } = await api.post<{ step?: string }>('shell/default', { name });
      await live.retry();
      back(`${spoken(name)} is the default app shell now`, undoStep(step));
    });
  const remove = () =>
    void attempt('delete', async () => {
      const from = window.location.hash;
      const { step } = await api.post<{ step?: string }>('artifact/delete', { kind, name });
      setOpen('');
      await live.retry();
      const moves = window.location.hash === from;
      if (moves) go(place.room === 'activity' ? placeOf('activity') : { ...itemPlace(kind, name)!, item: '' }, { replace: true });
      await again();
      back(`Deleted ${spoken(name)}`, undoStep(step), () => moves && go(place));
    });
  const own: MenuItem[] = [{ id: 'rename', label: 'Rename', icon: Pencil, run: () => show('rename') }, { id: 'group', label: 'Move to a group', icon: Folder, run: () => show('group') }, ...(others ? [{ id: 'default', label: 'Make it the default', icon: Check, run: makeDefault }] : [])];
  const items = [...first, ...ruled(own), ...ruled([...last, { id: 'delete', label: `Delete ${noun}`, icon: Trash2, danger: true, run: () => show('delete') }])];
  return (
    <>
      <Menu label={`More for ${spoken(name)}`} icon={Ellipsis} end items={items} />
      <Dialog open={open === 'rename'} title={`Rename ${spoken(name)}`} onClose={close} actions={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button look="main" busy={busy === 'rename'} onClick={rename}>Rename</Button>
        </>
      }>
        <Field label="New name" value={next} error={error} maxLength={60} onEnter={rename} onChange={(v) => {
          setNext(v);
          setError('');
        }} help={clean && clean !== toComponentName(spoken(name)) ? `Your agent will know it as ${clean}.` : 'Its rounds and versions move with it.'} />
      </Dialog>
      <Dialog open={open === 'group'} title={`Move ${spoken(name)} to a group`} onClose={close} actions={
        <>
          {group ? <Button onClick={() => move('')}>Take it out</Button> : <Button onClick={close}>Cancel</Button>}
          <Button look="main" busy={busy === 'group'} onClick={() => move(next.trim())}>Move</Button>
        </>
      }>
        <Field label="Group" value={next} error={error} maxLength={GROUP_MAX} onEnter={() => move(next.trim())} onChange={(v) => {
          setNext(v);
          setError('');
        }} help="Groups gather designs under one heading in the list." />
        {groups.length > 0 && (
          <div className="fb-chips" role="group" aria-label="Groups you have">
            {groups.map((g) => <Chip key={g} on={next.trim() === g} onClick={() => {
              setNext(g);
              setError('');
            }}>{g}</Chip>)}
          </div>
        )}
      </Dialog>
      <Dialog open={open === 'delete' && !users.length} title={`Delete ${spoken(name)}?`} onClose={close} actions={
        <>
          <Button onClick={close}>Keep it</Button>
          <Button look="danger" icon={Trash2} busy={busy === 'delete'} onClick={remove}>Delete {noun}</Button>
        </>
      }>
        {error ? <p role="alert">{error}</p> : <p>It leaves your design system, with its examples. Undo brings it back.</p>}
      </Dialog>
      <Dialog open={open === 'delete' && users.length > 0} title={`You can’t delete ${spoken(name)} yet`} onClose={close} actions={
        <>
          <Button onClick={close}>Close</Button>
          {kind === 'component' && <ForAgent look="main" onClick={() => {
            close();
            void toAgent(freeAsk(name, users.map((a) => a.name)));
          }} />}
        </>
      }>
        <p>{kind === 'shell' ? `${users.length === 1 ? 'This scene sits' : `These ${users.length} scenes sit`} in it:` : `${users.length === 1 ? 'This design is' : `These ${users.length} designs are`} built with it, and would break without it:`}</p>
        <Users users={users} />
        <p>{kind === 'shell' ? `Open ${users.length === 1 ? 'it' : 'each one'} and choose another app shell, or None, under About this scene in the side panel. Then you can delete this one.` : `${users.length === 1 ? 'Its' : 'Their'} code has to change first, which your agent can do. Once ${users.length === 1 ? 'it no longer uses' : 'none of them use'} it, you can delete it here.`}</p>
      </Dialog>
    </>
  );
}
