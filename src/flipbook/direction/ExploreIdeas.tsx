import { useState } from 'react';
import { useDoing } from '../item/useDoing';
import { Check, Plus } from '../icons';
import { placeOf } from '../shell/address';
import { useTools } from '../shell/context';
import { Trouble, TryAgain } from '../shell/States';
import { go } from '../shell/useAddress';
import type { Entry } from '../../directionCatalog';
import { Button, Chip, IconButton } from '../ui';
import { Explore } from './Heads';
import { IdeaDialog } from './IdeaDialog';
import { IdeaForm, type IdeaAsk } from './IdeaForm';
import { Card, IdeaPicture } from './Pictures';
import { IDEA_TABS, TYPE_OF, allIdeas, groupsOf, ideasShown, type IdeaTab } from './ideas';
import { useBoard } from './useBoard';
import { useDraft } from './useDraft';
import { useKept } from './useKept';
import { CardsWait } from './Waits';

export function ExploreIdeas() {
  const { ideas: store, api } = useTools();
  const { data, error } = useKept(store);
  const board = useBoard();
  const own = useDoing(store.load);
  const [tab, setTab] = useState<IdeaTab>('flavors');
  const [group, setGroup] = useState('');
  const [find, setFind] = useState('');
  const [open, setOpen] = useState('');
  const { draft: form, set: setForm } = useDraft<IdeaAsk>('idea');
  const { toasts } = useTools();
  if (!data && error) return <Trouble title="The ideas didn’t load" line="Your board is fine." said={error}><TryAgain then={store.load} /></Trouble>;
  const room = { from: 'Your board', back: () => go(placeOf('direction', { tab: 'mood' })), title: 'Explore ideas', line: 'Nothing here is on your board until you add it.', find: { label: 'Find an idea', value: find, set: setFind }, tab, onTab: (id: IdeaTab) => { setTab(id); setGroup(''); }, tabs: IDEA_TABS };
  if (!data) return <Explore {...room}><CardsWait label="Reading the ideas" /></Explore>;
  const groups = groupsOf(data, tab);
  const at = groups.some((g) => g.id === group) ? group : '';
  const shown = ideasShown(data, tab, at, find);
  const entry = allIdeas(data).find((e) => e.id === open);
  const remove = (e: Entry) =>
    own.doing(e.id, async () => {
      const { step } = await api.post<{ step?: string }>('flavors/remove', { type: e.type, id: e.id });
      setOpen('');
      await Promise.all([store.load(), board.again()]);
      own.back(`Deleted ${e.name}`, own.undoStep(step), undefined, true);
    });
  return (
    <Explore {...room} more={<Button icon={Plus} onClick={() => setForm({ type: TYPE_OF[tab], entry: null })}>One of your own</Button>}>
      {!find.trim() && <div className="fb-groups">{[{ id: '', label: 'All' }, ...groups].map((g) => <Chip key={g.id} on={g.id === at} onClick={() => setGroup(g.id)}>{g.label}</Chip>)}</div>}
      {!shown.length && <p className="fb-explore-none">No idea has those words.</p>}
      <div className="fb-idea-grid" key={find.trim() ? 'found' : tab}>
        {shown.map((e) => {
          const on = board.has(e.id);
          return (
            <Card key={`${e.type}/${e.id}`} name={e.name} line={e.line} kind={e.type} onOpen={() => setOpen(e.id)} picture={(playing) => <IdeaPicture entry={e} playing={playing} />}>
              <IconButton label={on ? `Take ${e.name} off your board` : `Add ${e.name} to your board`} icon={on ? Check : Plus} pressed={on} aria-busy={board.waits(e.id) || undefined} disabled={board.waits(e.id)} onClick={() => board.toggle(e)} />
            </Card>
          );
        })}
      </div>
      {entry && !form && <IdeaDialog key={entry.id} entry={entry} catalog={data} on={board.has(entry.id)} busy={board.waits(entry.id)} toggle={() => board.toggle(entry)} close={() => setOpen('')} edit={entry.own ? () => setForm({ type: entry.type, entry }) : undefined} remove={entry.own ? () => void remove(entry) : undefined} />}
      {form && (
        <IdeaForm
          ask={form}
          put={(words) => setForm({ ...form, words })}
          close={() => {
            setForm(null);
            if (form.words) toasts.show({ text: form.entry ? 'Left it as it was' : 'Not added', action: { label: 'Undo', run: () => { setForm(form); go(placeOf('direction', { tab: 'mood', item: 'explore' })); } } });
          }}
          saved={async (id, step) => {
            await store.load();
            setForm(null);
            setOpen(form.entry ? id : '');
            if (!form.entry) {
              setTab(IDEA_TABS.find((t) => TYPE_OF[t.id] === form.type)!.id);
              setFind('');
              setGroup('');
            }
            own.back(form.entry ? 'Saved' : 'Added. It is first in the list', own.undoStep(step), undefined, true);
          }}
        />
      )}
    </Explore>
  );
}
