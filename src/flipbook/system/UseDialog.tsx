import { useEffect, useMemo, useState } from 'react';
import { Plus } from '../icons';
import { useDoing } from '../item/useDoing';
import { useLive, useTools } from '../shell/context';
import { spoken } from '../shell/places';
import { TryAgain } from '../shell/States';
import { niceName } from '../tokens/sheets';
import { Button, Dialog, SearchField, Segments, Switch, TextLink } from '../ui';
import { readSaid } from '../ui/failed';
import { Choice, MANY, Tick } from './Picks';
import { addNotes, addRequest, addedText, byKind, changeLine, differing, differs, few, hasNews, isChoice, isTicked, matching, pickEvery, shadesOf, sideOf, startUse, stateLine, takeAll, theirValues, toggleItem, valuesLine, willAdd, type Added, type Change, type Plan, type PlanItem, type PlanToken, type State, type System, type UseChoice } from './saved';

type Side = 'mine' | 'theirs';
const SIDES: { id: Side; label: string }[] = [{ id: 'mine', label: 'Keep mine' }, { id: 'theirs', label: 'Use saved' }];
const BACK: { id: Side; label: string }[] = [{ id: 'mine', label: 'Leave out' }, { id: 'theirs', label: 'Bring back' }];
const OPEN = 8;

type Shades = { light: string; dark: string };
const Shown = ({ of, color, both }: { of: Shades; color: boolean; both: boolean }) => (
  <span className="fb-pick-value">
    {color && <i style={{ backgroundColor: of.light }} />}
    <code>{of.light}</code>
    {both && (
      <>
        in dark
        {color && <i style={{ backgroundColor: of.dark }} />}
        <code>{of.dark}</code>
      </>
    )}
  </span>
);

export function UseDialog({ system, load, onClose }: { system: System; load: () => Promise<void>; onClose: () => void }) {
  const { api, live, toasts } = useTools();
  const { project } = useLive();
  const { flat } = project!.tokens;
  const [plan, setPlan] = useState<Plan | null>(null);
  const [failed, setFailed] = useState('');
  const [choice, setChoice] = useState<UseChoice | null>(null);
  const [change, setChange] = useState<Change | null>(null);
  const [find, setFind] = useState('');
  const [made, setMade] = useState<(Added & { step?: string }) | null>(null);
  const { busy, doing, back, undoStep } = useDoing(load);
  const read = () =>
    api.get<Plan>(`systems/plan?id=${encodeURIComponent(system.id)}`).then(
      (got) => {
        setPlan(got);
        setChoice(startUse(got));
        setFailed('');
      },
      (e) => setFailed(readSaid(e)),
    );
  useEffect(() => void read(), []);
  const mine = useMemo(() => shadesOf(flat), [flat]);
  const theirs = useMemo(() => shadesOf(plan ? theirValues(plan) : []), [plan]);
  const title = `Use ${system.name} in this project`;

  if (!plan || !choice) {
    return (
      <Dialog open title={title} onClose={onClose} actions={<><Button onClick={onClose}>Close</Button>{failed && <TryAgain then={read} />}</>}>
        <p role={failed ? 'alert' : 'status'}>{failed || 'Comparing it with what is here.'}</p>
      </Dialog>
    );
  }

  const finish = (out: Added & { step?: string }) => {
    onClose();
    if (out.step) back(addedText(out), undoStep(out.step), undefined, true, hasNews(out));
    else toasts.show({ text: addedText(out), stays: hasNews(out) });
  };
  if (made) {
    return (
      <Dialog open title={`Added ${system.name}`} onClose={() => finish(made)} actions={<Button look="main" onClick={() => finish(made)}>Done</Button>}>
        <div className="fb-picks">
          {addNotes(made).map((n) => (
            <section key={n.title}>
              <h3>{n.title}</h3>
              <p>{n.line}</p>
              {n.code && <code className="fb-pick-code">{n.code}</code>}
            </section>
          ))}
        </div>
      </Dialog>
    );
  }

  const { items, tokens, rules } = plan;
  const add = () =>
    doing('add', async () => {
      const made = await api.post<Added & { step?: string }>('systems/add', addRequest(plan, choice));
      await Promise.all([live.retry(), load()]);
      if (hasNews(made)) setMade(made);
      else finish(made);
    });
  const flip = (key: string) => {
    const next = toggleItem(items, choice.on, key);
    setChoice({ ...choice, on: next.on });
    setChange(next);
  };
  const every = (all: boolean) => {
    setChoice({ ...choice, on: pickEvery(items, choice.on, all) });
    setChange(null);
  };
  const take = (key: string, side: Side) => {
    const taken = new Set(choice.taken);
    if (side === 'theirs') taken.add(key);
    else taken.delete(key);
    setChoice({ ...choice, taken });
  };
  const all = (side: Side) => {
    setChoice(takeAll(plan, choice, side === 'theirs'));
    setChange(null);
  };

  const same = items.filter((x) => x.state === 'same');
  const others = items.filter((x) => x.state !== 'same');
  const listed = matching(others, find);
  const differ = differing(plan, choice);
  const differCount = differ.items.length + differ.values.length;
  const coming = willAdd(plan, choice);
  const row = (x: PlanItem) => {
    const name = spoken(x.name);
    const note = stateLine(plan, x, choice.on);
    if (isTicked(x)) return <Tick key={x.key} title={name} note={note} on={choice.on.has(x.key)} onChange={() => flip(x.key)} />;
    return (
      <Choice key={x.key} title={name} line={note}>
        {differs(x) && <Segments label={name} value={choice.on.has(x.key) ? 'theirs' : 'mine'} options={SIDES} onChange={() => flip(x.key)} />}
      </Choice>
    );
  };
  const sides = (x: { key: string; state: State }, label: string) => <Segments label={label} value={choice.taken.has(x.key) ? 'theirs' : 'mine'} options={x.state === 'removed' ? BACK : SIDES} onChange={(side) => take(x.key, side)} />;
  const tokenRow = (t: PlanToken) => {
    const name = niceName(t.path);
    if (t.state === 'blocked') return <Choice key={t.key} title={name} line="Its name collides with a token here, so this one can’t come along" />;
    const color = t.type === 'color';
    const a = t.mine && mine(t.mine);
    const b = theirs(t.theirs);
    const both = b.light !== b.dark || Boolean(a && a.light !== a.dark);
    const line = (
      <>
        {t.state === 'edited' && 'You changed it here'}
        {t.state === 'removed' && 'You deleted it here'}
        {a && <span>Yours <Shown of={a} color={color} both={both} /></span>}
        <span>Saved <Shown of={b} color={color} both={both} /></span>
      </>
    );
    return <Choice key={t.key} title={name} line={line}>{sides(t, name)}</Choice>;
  };
  const tokenRows = tokens.filter((t) => isChoice(t) || t.state === 'blocked');
  const ruleRows = rules.filter(isChoice);

  return (
    <Dialog
      open
      title={title}
      onClose={onClose}
      actions={
        <>
          <p className="fb-pick-said" role="status">{coming ? `Adds ${coming}.` : 'Nothing new to add.'}</p>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="main" icon={Plus} busy={busy === 'add'} disabled={!coming} onClick={() => void add()}>Add to this project</Button>
        </>
      }
    >
      <div className="fb-picks">
        <p>What is here stays as it is, unless you pick the saved one.</p>
        {differCount > 0 && (
          <Choice title={differCount === 1 ? 'One thing differs' : `${differCount} things differ`} line="Pick for all of them, or one by one below">
            <Segments label="Everything that differs" value={sideOf(plan, choice) as Side} options={SIDES} onChange={all} />
          </Choice>
        )}
        {items.length > 0 && (
          <section>
            <header>
              <h3>Designs</h3>
              {items.some(isTicked) && (
                <>
                  <TextLink onClick={() => every(true)}>Pick all</TextLink>
                  <TextLink onClick={() => every(false)}>Pick none</TextLink>
                </>
              )}
            </header>
            {others.length > MANY && <SearchField label="Find a design" value={find} onChange={setFind} />}
            <p className="fb-pick-said" role="status">{change ? changeLine(change) : ''}</p>
            {byKind(listed).map((g) => (
              <fieldset key={g.kind}>
                <legend>{g.title}</legend>
                {g.items.map(row)}
              </fieldset>
            ))}
            {others.length > 0 && !listed.length && <p>Nothing here has that name.</p>}
            {same.length > 0 && <p>Already here: {few(same.map((x) => spoken(x.name)), 12)}.</p>}
          </section>
        )}
        {tokens.length > 0 && (
          <section>
            <Choice title="Tokens" line={choice.tokens ? valuesLine(tokens) : 'Only the missing ones your picked designs use'}>
              <Switch label="Tokens" on={choice.tokens} onChange={(on) => setChoice({ ...choice, tokens: on })} />
            </Choice>
            {choice.tokens && tokenRows.length > 0 && (
              <details open={tokenRows.length <= OPEN}>
                <summary>Tokens to look at <span>{tokenRows.length}</span></summary>
                {tokenRows.map(tokenRow)}
              </details>
            )}
          </section>
        )}
        {rules.length > 0 && (
          <section>
            <Choice title="Rules" line={choice.rules ? valuesLine(rules) : 'None of them'}>
              <Switch label="Rules" on={choice.rules} onChange={(on) => setChoice({ ...choice, rules: on })} />
            </Choice>
            {choice.rules && ruleRows.length > 0 && (
              <details open={ruleRows.length <= OPEN}>
                <summary>Rules to look at <span>{ruleRows.length}</span></summary>
                {ruleRows.map((r) => <Choice key={r.key} title={r.title} line={r.state === 'removed' ? 'You deleted it here' : r.state === 'edited' ? 'You changed it here' : 'Different from the one here'}>{sides(r, r.title)}</Choice>)}
              </details>
            )}
          </section>
        )}
      </div>
    </Dialog>
  );
}
