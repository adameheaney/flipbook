import { memo, useRef, useState } from 'react';
import { useDoing } from '../item/useDoing';
import { Check, ClipboardPaste, ExternalLink, Plus } from '../icons';
import { placeOf } from '../shell/address';
import { useTools } from '../shell/context';
import { Trouble, TryAgain } from '../shell/States';
import { go } from '../shell/useAddress';
import type { Catalog, Entry } from '../../directionCatalog';
import { Button, Chip, IconButton } from '../ui';
import { FoundDialog } from './FoundDialog';
import { Explore } from './Heads';
import { IdeaDialog } from './IdeaDialog';
import { IdeaForm, type IdeaAsk } from './IdeaForm';
import { Card, IdeaPicture, ShotOrLetter, logoOf } from './Pictures';
import { IDEA_TABS, TYPE_OF, allIdeas, groupsOf, ideasShown, tagsOf, type IdeaTab } from './ideas';
import { SiteDialog } from './SiteDialog';
import { SITES_TAB, siteGroups, sitesShown, type Found } from './sites';
import { useBoard } from './useBoard';
import { useDraft } from './useDraft';
import { useKept } from './useKept';
import { CardsWait } from './Waits';

type Tab = IdeaTab | typeof SITES_TAB;
const TABS: { id: Tab; label: string }[] = [...IDEA_TABS, { id: SITES_TAB, label: 'Sites' }];

type IdeaCardProps = { entry: Entry; catalog: Catalog; on: boolean; waits: boolean; open: (id: string) => void; toggle: (entry: Entry) => void };

const IdeaCard = memo(function IdeaCard({ entry, catalog, on, waits, open, toggle }: IdeaCardProps) {
  return (
    <Card name={entry.name} line={entry.line} kind={entry.type} logo={logoOf(entry)} tags={tagsOf(entry, catalog)} onOpen={() => open(entry.id)} picture={(playing) => <IdeaPicture entry={entry} playing={playing} />}>
      <IconButton label={on ? `Take ${entry.name} off your board` : `Add ${entry.name} to your board`} icon={on ? Check : Plus} pressed={on} aria-busy={waits || undefined} disabled={waits} onClick={() => toggle(entry)} />
    </Card>
  );
});

export function ExploreIdeas() {
  const { ideas: store, api } = useTools();
  const { data, error } = useKept(store);
  const board = useBoard();
  const own = useDoing(store.load);
  const toggling = useRef(board.toggle);
  toggling.current = board.toggle;
  const [toggle] = useState(() => (e: Entry) => void toggling.current(e));
  const [tab, setTab] = useState<Tab>('flavors');
  const [group, setGroup] = useState('');
  const [find, setFind] = useState('');
  const [open, setOpen] = useState('');
  const [site, setSite] = useState('');
  const { draft: form, set: setForm } = useDraft<IdeaAsk>('idea');
  const { draft: found, set: setFound, bring: bringFound } = useDraft<Found>('found');
  const { toasts } = useTools();
  if (!data && error) return <Trouble title="The ideas didn’t load" line="Your board is fine." said={error}><TryAgain then={store.load} /></Trouble>;
  const room = { from: 'Your board', back: () => go(placeOf('direction', { tab: 'mood' })), title: 'Explore ideas', line: tab === SITES_TAB && !find.trim() ? 'Good places to look outside Flipbook. Your agent knows this list too.' : 'Nothing here is on your board until you add it.', find: { label: 'Find an idea', value: find, set: setFind }, tab, onTab: (id: Tab) => { setTab(id); setGroup(''); }, tabs: TABS };
  if (!data) return <Explore {...room}><CardsWait label="Reading the ideas" /></Explore>;
  const groups = tab === SITES_TAB ? siteGroups(data) : groupsOf(data, tab);
  const at = groups.some((g) => g.id === group) ? group : '';
  const shown = tab === SITES_TAB && !find.trim() ? [] : ideasShown(data, tab === SITES_TAB ? 'flavors' : tab, at, find);
  const sites = tab === SITES_TAB || find.trim() ? sitesShown(data, at, find) : [];
  const looking = data.sites.list.find((s) => s.id === site);
  const entry = allIdeas(data).find((e) => e.id === open);
  const remove = (e: Entry) =>
    own.doing(e.id, async () => {
      const { step } = await api.post<{ step?: string }>('flavors/remove', { type: e.type, id: e.id });
      setOpen('');
      await Promise.all([store.load(), board.again()]);
      own.back(`Deleted ${e.name}`, own.undoStep(step), undefined, true);
    });
  return (
    <Explore {...room} more={tab === SITES_TAB ? <Button icon={ClipboardPaste} onClick={() => setFound({ what: '', found: '' })}>Use something you found</Button> : <Button icon={Plus} onClick={() => setForm({ type: TYPE_OF[tab], entry: null })}>One of your own</Button>}>
      {!find.trim() && <div className="fb-groups">{[{ id: '', label: 'All' }, ...groups].map((g) => <Chip key={g.id} on={g.id === at} onClick={() => setGroup(g.id)}>{g.label}</Chip>)}</div>}
      {!shown.length && !sites.length && <p className="fb-explore-none">Nothing here has those words.</p>}
      <div className="fb-idea-grid" key={find.trim() ? 'found' : tab}>
        {shown.map((e) => <IdeaCard key={`${e.type}/${e.id}`} entry={e} catalog={data} on={board.has(e.id)} waits={Boolean(board.waits(e.id))} open={setOpen} toggle={toggle} />)}
        {sites.map((s) => (
          <Card key={`site/${s.id}`} name={s.name} line={s.line} kind="site" logo={s.logo} tags={s.needs} onOpen={() => setSite(s.id)} picture={() => <ShotOrLetter image={s.image} name={s.name} />}>
            <a className="fb-site-out" href={s.link} target="_blank" rel="noreferrer noopener" aria-label={`Open ${s.name} in your browser`}><ExternalLink aria-hidden />Open</a>
          </Card>
        ))}
      </div>
      {looking && <SiteDialog site={looking} close={() => setSite('')} />}
      {found && (
        <FoundDialog
          found={found}
          put={setFound}
          done={() => setFound(null)}
          close={() => {
            setFound(null);
            if (found.what.trim() || found.found.trim()) toasts.show({ text: 'Not copied', action: { label: 'Undo', run: () => { bringFound(found); go(placeOf('direction', { tab: 'mood', item: 'explore' })); } } });
          }}
        />
      )}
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
