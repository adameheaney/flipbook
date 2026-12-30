import { memo, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { BookOpen, Frame, Image, Keyboard, LayoutGrid, ListChecks, MessageSquareText, NotebookPen, Save, Settings, TriangleAlert, Users, WholeWord } from '../icons';
import { librarySections } from '../../libraryList';
import type { Artifact, Kind } from '../../types';
import { Activity } from '../activity/Activity';
import { FlowList } from '../flow/FlowList';
import { inFlows } from '../flow/pages';
import { LinkedNews } from '../item/LinkedNews';
import { New } from '../item/New';
import { useLinked } from '../item/useLinked';
import { Tiles } from '../item/Tiles';
import { IconButton, Row, SearchField, Segments, type Icon } from '../ui';
import { ROOM_NAMES, addressOf, placeOf, type Room } from './address';
import { LeftOut } from './LeftOut';
import { Group, Head, None } from './ListParts';
import { PAGE_NAMES, itemsOf, kindOfPlace, spoken, type Data, type Shown } from './places';
import { useLive, useTools } from './context';
import { SyncButton } from '../sync/Sync';
import { go } from './useAddress';
import { isBroken } from '../flip/failures';
export type Wall = { on: boolean; set: (on: boolean) => void };
type ListProps = { shown: Shown; data: Data };

const NONE = { page: 'Whole pages of your product will be listed here.', component: 'The pieces your scenes are built from.', shell: 'The frames your scenes sit in.' };

const Designs = memo(function Designs({ shown, data, wall, kind, find = '', skip }: ListProps & { wall: Wall; kind: Kind; find?: string; skip?: Set<string> }) {
  const { failures } = useTools();
  const failed = useSyncExternalStore(failures.subscribe, failures.all);
  const all = itemsOf(data, kind);
  const has = (a: Artifact) => !skip?.has(a.name) && spoken(a.name).toLowerCase().includes(find.trim().toLowerCase());
  const torn = [...all.waiting, ...all.rest].filter((a) => a.hasCode && isBroken(failed.get(a.dir)) && has(a)).sort((a, b) => a.name.localeCompare(b.name));
  const waiting = all.waiting.filter((a) => has(a) && !torn.includes(a));
  const rest = all.rest.filter((a) => has(a) && !torn.includes(a));
  if (!waiting.length && !rest.length && !torn.length) return <None>{find.trim() ? 'Nothing here has that name.' : skip?.size ? 'Every scene is in a flow.' : NONE[kind]}</None>;
  const tiles = (items: Artifact[]) => <Tiles items={items} current={shown.artifact?.name ?? ''} onOpen={() => wall.set(false)} />;
  return (
    <>
      {torn.length > 0 && <Group title="Needs fixing" count={torn.length}>{tiles(torn)}</Group>}
      {waiting.length > 0 && <Group title="Waiting for you" count={waiting.length}>{tiles(waiting)}</Group>}
      {librarySections(rest).filter((s) => s.items.length).map(({ id, label, items }) => {
        const title = label || (skip?.size ? 'Not in a flow' : waiting.length || torn.length ? 'Everything else' : undefined);
        return <Group key={id} title={title} count={title ? items.length : undefined}>{tiles(items)}</Group>;
      })}
    </>
  );
});

const total = (data: Data, kind: Kind) => data.project.artifacts.filter((a) => a.kind === kind).length;
const ShowAll = ({ wall }: { wall: Wall }) => <IconButton label={wall.on ? 'Back to the list' : 'Show them all'} icon={LayoutGrid} pressed={wall.on} onClick={() => wall.set(!wall.on)} />;

const useInside = () => Boolean(useLive().workspace?.current.saved);

function Scenes(props: ListProps & { wall: Wall }) {
  const inside = useInside();
  const flows = props.wall.on ? [] : (props.data.project.flows ?? []);
  const skip = useMemo(() => inFlows(flows), [props.wall.on, props.data.project.flows]);
  return (
    <>
      <Head title="Scenes">
        <div className="fb-list-do">
          {total(props.data, 'page') > 0 && <ShowAll wall={props.wall} />}
          {!inside && <New noun="scene" />}
        </div>
      </Head>
      {flows.length > 0 && <FlowList flows={flows} shown={props.shown} data={props.data} />}
      {!(flows.length && props.data.project.artifacts.every((a) => a.kind !== 'page' || skip.has(a.name))) && <Designs {...props} kind="page" skip={skip} />}
    </>
  );
}

const GROUPS: [string, string, string][] = [
  ['color', 'Color', 'Surfaces, text, lines, status'],
  ['type', 'Type', 'Fonts and text styles'],
  ['space', 'Shape and space', 'Corners, controls, spacing'],
  ['motion', 'Motion and depth', 'Speed, states, shadows'],
  ['other', 'Other', 'Your own, outside the standard'],
];

const TAB_NAMES: Record<string, string> = { components: 'Components', shells: 'App shells', tokens: 'Tokens' };

function System(props: ListProps & { wall: Wall }) {
  const { doors } = useTools();
  const inside = useInside();
  const { place } = props.shown;
  const kind = kindOfPlace(place);
  const { artifacts, tokens } = props.data.project;
  const save = () => {
    go(placeOf('saved'));
    doors.ask('save-system');
  };
  const [find, setFind] = useState('');
  const { linked, again } = useLinked(kind === 'component');
  const searchable = kind === 'component' && (total(props.data, kind) > 0 || Boolean(linked?.ready && linked.leftOut.length));
  return (
    <>
      <Head title={inside ? TAB_NAMES[place.tab] : 'System'}>
        <div className="fb-list-do">
          {kind && total(props.data, kind) > 0 && <ShowAll wall={props.wall} />}
          {!inside && <SyncButton />}
          {!inside && (artifacts.length > 0 || tokens.flat.length > 0) && <IconButton label="Save as a design system" icon={Save} onClick={save} />}
          {!inside && kind === 'component' && <New noun="component" />}
        </div>
        {!inside && <Segments label="System" value={place.tab} onChange={(tab) => go(placeOf('system', { tab }))} options={Object.entries(TAB_NAMES).map(([id, label]) => ({ id, label }))} />}
        {searchable && <SearchField label="Find a component" value={find} onChange={setFind} />}
      </Head>
      {kind === 'component' && <LinkedNews linked={linked} again={again} />}
      {kind ? (
        <Designs key={kind} {...props} kind={kind} find={kind === 'component' ? find : ''} />
      ) : (
        <Group>
          {GROUPS.map(([id, title, note]) => <Row key={id} title={title} note={note} href={addressOf(placeOf('system', { tab: 'tokens', item: id }))} current={place.item === id} />)}
        </Group>
      )}
      {kind === 'component' && <LeftOut linked={linked} again={again} find={find} />}
    </>
  );
}

const PAGES: Record<'direction' | 'help' | 'settings', [string, string, Icon][]> = {
  direction: [['product', 'What it is and who for', BookOpen], ['brief', 'How it should look and feel', NotebookPen], ['rules', 'What your agent always follows', ListChecks], ['mood', 'What it should feel like', Image]],
  help: [['how', 'From asking to approving', BookOpen], ['together', 'Share your design system', Users], ['told', 'And where to change it', MessageSquareText], ['fix', 'What to try first', TriangleAlert], ['words', 'Round, option, scene', WholeWord], ['keys', 'Get around faster', Keyboard]],
  settings: [['agent', 'Connection and guide', MessageSquareText], ['app', 'Theme, start and checks', Settings], ['space', 'Folder and storage', Frame]],
};

function Pages({ room, tab, rules }: { room: 'direction' | 'help' | 'settings'; tab: string; rules: number }) {
  const { board } = useTools();
  const pins = useSyncExternalStore(board.subscribe, board.get).data?.pins.length;
  useEffect(() => {
    if (room === 'direction' && !board.get().data) void board.load();
  }, [room, board]);
  const noteOf = (id: string, note: string) => (id === 'rules' ? (rules ? `${rules} your agent always follows` : 'None yet') : id === 'mood' && pins ? `${pins} on your board` : note);
  return (
    <>
      <Head title={ROOM_NAMES[room]} />
      <Group>
        {PAGES[room].map(([id, note, icon]) => <Row key={id} title={PAGE_NAMES[id]} note={noteOf(id, note)} icon={icon} href={addressOf(placeOf(room, { tab: id }))} current={tab === id} />)}
      </Group>
    </>
  );
}

export const NoList = ({ room, line }: { room: Room; line: string }) => (
  <>
    <Head title={ROOM_NAMES[room]} />
    <None>{line}</None>
  </>
);

export const listsPages = (room: Room): room is 'direction' | 'help' | 'settings' => Object.hasOwn(PAGES, room);

export const List = memo(function List({ shown, data, wall }: ListProps & { wall: Wall }) {
  const { place } = shown;
  if (place.room === 'activity') return <Activity shown={shown} data={data} />;
  if (place.room === 'system') return <System shown={shown} data={data} wall={wall} />;
  if (listsPages(place.room)) return <Pages room={place.room} tab={place.tab} rules={data.project.standards.length} />;
  return <Scenes shown={shown} data={data} wall={wall} />;
});
