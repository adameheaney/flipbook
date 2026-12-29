import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { KeyboardEvent } from 'react';
import { Bell, Compass, Copy, Frame, History, Laptop, ListChecks, Monitor, Moon, Plus, Redo2, RefreshCw, Save, Search as Glass, Send, Smartphone, Sun, SwatchBook, Tablet, Undo2 } from '../icons';
import { useLive, useTools } from '../shell/context';
import type { Shown } from '../shell/places';
import { inWords, type HistoryNow } from '../shell/undoing';
import { goToToken } from '../tokens/landing';
import { Kbd, Modal, moveTo, type Icon } from '../ui';
import { featuresOf, type Feature } from './features';
import { askHit, askText, atRest, countSaid, entriesOf, find, type Entry, type Group, type Hit } from './find';
import { useAgentApp, useToAgent } from '../shell/ForAgent';

const ICONS: Record<Group, Icon> = { 'Waiting for you': Bell, Designs: Frame, Pages: Compass, Rounds: History, Tokens: SwatchBook, Rules: ListChecks, Do: Moon, 'Your agent': Copy };
const FEATURES: Record<string, Icon> = { 'new-scene': Plus, 'new-component': Plus, 'new-rule': Plus, 'save-system': Save, share: Send, versions: History, phone: Smartphone, tablet: Tablet, laptop: Laptop, monitor: Monitor, dark: Moon, light: Sun };

export function Search({ shown, onFeature, onClose }: { shown: Shown | null; onFeature: (feature: Feature) => void; onClose: () => void }) {
  const { undoing, theme, sync } = useTools();
  const { project, runs, workspace } = useLive();
  const hasApp = Boolean(workspace && !workspace.current.isDefault);
  const toAgent = useToAgent();
  const app = useAgentApp();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const [past, setPast] = useState<HistoryNow | null>(null);
  useSyncExternalStore(theme.subscribe, theme.get);
  const dark = document.documentElement.dataset.theme === 'dark';
  useEffect(() => {
    let on = true;
    input.current?.focus();
    undoing.now().then((h) => on && setPast(h), () => {});
    return () => {
      on = false;
    };
  }, [undoing]);

  const acts = useMemo(() => {
    const names = (project?.artifacts ?? []).map((a) => a.name);
    const act = (what: string, label: string, note: string, more: string, icon: Icon, run: () => unknown) => ({ entry: { id: `do:${what}`, group: 'Do', label, note, more } satisfies Entry as Entry, icon, run });
    return [
      ...(past?.canUndo ? [act('undo', 'Undo', inWords(past.undoLabel, names), 'back revert', Undo2, undoing.undo)] : []),
      ...(past?.canRedo ? [act('redo', 'Redo', inWords(past.redoLabel, names), 'again', Redo2, undoing.redo)] : []),
      ...(hasApp ? [act('sync', 'Sync with your app', 'Brings in what is missing', 'link repo repository update refresh components tokens', RefreshCw, sync.open)] : []),
      act('theme', dark ? 'Switch to light' : 'Switch to dark', 'How Flipbook itself looks', 'theme mode appearance', dark ? Sun : Moon, () => theme.set(dark ? 'light' : 'dark')),
    ];
  }, [past, project, dark, undoing, theme, sync, hasApp]);
  const entries = useMemo(() => entriesOf(project ? { project, runs } : null), [project, runs]);
  const features = useMemo(() => featuresOf(project ? { project, runs } : null, shown), [project, runs, shown]);
  const asked = query.trim();
  const sections = useMemo(() => {
    const doing = acts.map((a) => a.entry);
    return asked ? [...find([...entries, ...doing, ...features], asked), askHit(asked, app?.name)] : atRest(entries, doing);
  }, [entries, acts, features, asked, app]);
  const hits = sections.flatMap((s) => s.hits);
  const on = Math.min(at, hits.length - 1);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [on, sections]);

  const choose = (hit: Hit) => {
    onClose();
    if (hit.id === 'ask') return void toAgent(askText(asked));
    if (hit.token) return goToToken(hit.token);
    if (hit.href) return void (window.location.hash = hit.href);
    const feature = features.find((f) => f.id === hit.id);
    if (feature) return onFeature(feature);
    acts.find((a) => a.entry.id === hit.id)?.run();
  };
  const keys = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      return onClose();
    }
    if (e.key === 'Enter' && hits[on]) {
      e.preventDefault();
      return choose(hits[on]);
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const next = moveTo(e.key, on, hits.map(() => ({})));
    if (next >= 0) setAt(next);
  };
  const found = asked ? hits.length - 1 : hits.length;
  let n = -1;
  return (
    <Modal open className="fb-search" label="Search" onClose={onClose}>
      <div className="fb-search-ask">
        <Glass aria-hidden />
        <input ref={input} type="text" role="combobox" aria-label="Search" aria-expanded aria-controls={id} aria-autocomplete="list" aria-activedescendant={hits.length ? `${id}-${on}` : undefined} placeholder="Find a design, a page, or something to do" autoComplete="off" spellCheck={false} value={query} onKeyDown={keys} onChange={(e) => {
          setQuery(e.target.value);
          setAt(0);
        }} />
        <Kbd>Esc</Kbd>
      </div>
      <p className="fb-sr" role="status">{asked ? countSaid(found) : ''}</p>
      <div ref={list} id={id} className="fb-search-list" role="listbox" aria-label="Results">
        {asked && !found && <p className="fb-search-none">Nothing here is called that.</p>}
        {sections.map(({ title, hits: rows }) => (
          <div key={title} role="group" aria-label={title}>
            <h3 aria-hidden>{title}</h3>
            {rows.map((hit) => {
              const mine = ++n;
              const Face = acts.find((a) => a.entry.id === hit.id)?.icon ?? FEATURES[hit.id.replace('feature:', '')] ?? ICONS[hit.group];
              return (
                <div key={hit.id} id={`${id}-${mine}`} role="option" aria-selected={mine === on} className="fb-search-hit" onPointerMove={() => mine !== on && setAt(mine)} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(hit)}>
                  <Face aria-hidden />
                  <b>{hit.label}</b>
                  {hit.note && <small>{hit.note}</small>}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </Modal>
  );
}
