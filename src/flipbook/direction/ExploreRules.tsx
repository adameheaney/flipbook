import { useState } from 'react';
import { addedAs, catalogShown, ruleFromCatalog, type CatalogRule } from '../../ruleCatalog';
import { Check, Plus } from '../icons';
import { placeOf } from '../shell/address';
import { useLive, useTools } from '../shell/context';
import { Trouble, TryAgain } from '../shell/States';
import { go } from '../shell/useAddress';
import { Button } from '../ui';
import { Explore } from './Heads';
import { useRules } from './RulesPage';
import { reachLine } from './rules';
import { useKept } from './useKept';
import { useQueue } from './useQueue';
import { RulesWait } from './Waits';

export function ExploreRules() {
  const { catalog: store } = useTools();
  const { data, error } = useKept(store);
  const { project } = useLive();
  const { put } = useRules();
  const line = useQueue();
  const [group, setGroup] = useState('');
  const [find, setFind] = useState('');
  if (!data && error) return <Trouble title="The rules didn’t load" line="Your own rules are fine." said={error}><TryAgain then={store.load} /></Trouble>;
  const tab = group || (data?.groups[0].id ?? '');
  const room = { from: 'Your rules', back: () => go(placeOf('direction', { tab: 'rules' })), title: 'Explore rules', line: 'Ones Flipbook recommends. Add what fits, and your agent follows it from the next round.', find: { label: 'Find a rule', value: find, set: setFind }, tab, onTab: setGroup, tabs: (data?.groups ?? []).map((g) => ({ id: g.id, label: g.name })) };
  if (!data) return <Explore {...room}><RulesWait label="Reading the rules" /></Explore>;
  const shown = catalogShown(data, find, find.trim() ? '' : tab);
  const toggle = (entry: CatalogRule, on: boolean) =>
    line.add(entry.id, async () => {
      await (on
        ? put((now) => now.filter((r) => r !== addedAs(entry, now)), `Took “${entry.title}” out of your rules`)
        : put((now) => (addedAs(entry, now) ? now : [...now, ruleFromCatalog(entry, new Date())]), `Added “${entry.title}”`));
    });
  return (
    <Explore {...room}>
      <div className="fb-rule-list">
        {!shown.length && <p>No rule has those words.</p>}
        {shown.map((r) => {
          const on = Boolean(addedAs(r, project!.standards));
          return (
            <article key={r.id}>
              <div>
                <h2>{r.title}</h2>
                <small>{reachLine({ ...r, rule: r.rule })}</small>
              </div>
              <p>{r.rule}</p>
              <Button look={on ? 'main' : 'plain'} icon={on ? Check : Plus} busy={line.waits(r.id)} aria-pressed={on} aria-label={`${on ? 'Added' : 'Add'}: ${r.title}`} onClick={() => toggle(r, on)}>{on ? 'Added' : 'Add'}</Button>
            </article>
          );
        })}
      </div>
    </Explore>
  );
}
