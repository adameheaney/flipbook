import { useEffect, useMemo, useRef, useState } from 'react';
import { Save } from '../icons';
import { useTools } from '../shell/context';
import { spoken } from '../shell/places';
import { TryAgain } from '../shell/States';
import { undoSaid } from '../shell/undoing';
import { Button, Dialog, Field, SearchField, Switch, TextLink } from '../ui';
import { readSaid } from '../ui/failed';
import { Choice, MANY, Tick } from './Picks';
import { bringsLine, byKind, canSave, changeLine, matching, nothingToSave, saveNotes, saveRequest, savedAloud, savedText, takenBy, toggled, tokensCome, withKeys, type Change, type Offer, type SaveChoice, type Saved, type System } from './saved';

type Props = { systems: System[]; load: () => Promise<void>; onClose: () => void };

export function SaveDialog({ systems, load, onClose }: Props) {
  const { api, toasts } = useTools();
  const [offer, setOffer] = useState<Offer | null>(null);
  const [failed, setFailed] = useState('');
  const [choice, setChoice] = useState<SaveChoice>({ name: '', on: new Set(), tokens: true, rules: true, product: false });
  const [change, setChange] = useState<Change | null>(null);
  const [find, setFind] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Saved | null>(null);
  const here = useRef(true);
  const working = useRef(false);
  const read = () =>
    api.get<Offer>('systems/offer').then(
      (got) => {
        setOffer(got);
        setFailed('');
        setChoice((c) => ({ ...c, name: c.name || got.name, on: new Set(withKeys(got.items).map((x) => x.key)) }));
      },
      (e) => setFailed(readSaid(e)),
    );
  useEffect(() => {
    here.current = true;
    void read();
    return () => {
      here.current = false;
    };
  }, []);
  const items = useMemo(() => withKeys(offer?.items ?? []), [offer]);
  const set = (more: Partial<SaveChoice>) => {
    setChoice((c) => ({ ...c, ...more }));
    setError('');
  };
  const pickAll = (all: boolean) => {
    set({ on: new Set(all ? items.map((x) => x.key) : []) });
    setChange(null);
  };
  const flip = (key: string) => {
    const next = toggled(items, choice.on, key);
    set({ on: next.on });
    setChange(next);
  };

  const taken = takenBy(systems, choice.name);
  const isOpen = Boolean(taken?.open);
  const can = Boolean(offer) && canSave(choice, offer!) && !isOpen;
  const save = async () => {
    if (!can || working.current) return;
    working.current = true;
    setBusy(true);
    setError('');
    try {
      const saved = await api.post<Saved>('systems/save', saveRequest(choice, Boolean(taken)));
      await load();
      const plain = !saveNotes(saved).length;
      if (here.current && !plain) setDone(saved);
      else {
        if (here.current) onClose();
        toasts.show({ text: savedAloud(saved), stays: !plain });
      }
    } catch (e) {
      await load();
      if (here.current) setError(undoSaid(e));
      else toasts.show({ text: undoSaid(e), bad: true });
    } finally {
      working.current = false;
      setBusy(false);
    }
  };

  if (done) {
    return (
      <Dialog open title={savedText(done)} onClose={onClose} actions={<Button look="main" onClick={onClose}>Done</Button>}>
        <div className="fb-picks">
          {saveNotes(done).map((n) => (
            <section key={n.title}>
              <h3>{n.title}</h3>
              <ul className="fb-pick-why">{n.rows.map((r) => <li key={r.name}><b>{r.name}</b>: {r.why}</li>)}</ul>
            </section>
          ))}
        </div>
      </Dialog>
    );
  }
  if (!offer || nothingToSave(offer)) {
    return (
      <Dialog open title="Save as a design system" onClose={onClose} actions={<><Button onClick={onClose}>Close</Button>{failed && <TryAgain then={read} />}</>}>
        <p role={failed ? 'alert' : 'status'}>{failed || (offer ? 'There is nothing to save yet. Pick a look or approve a design first.' : 'Looking at what is here.')}</p>
      </Dialog>
    );
  }
  const help = taken ? `You already saved a design system named ${taken.name}. Replacing it takes out what you don’t save this time. You can also use another name.` : 'Kept on this computer, for any of your projects. Scenes stay in this one.';
  const openSaid = isOpen ? `${taken!.name} is the project that is open, so what you change here is already in it. Use another name to save a copy.` : '';
  const linked = items.some((x) => x.linked && choice.on.has(x.key));
  const shown = matching(items, find);
  return (
    <Dialog
      open
      title="Save as a design system"
      onClose={onClose}
      actions={
        <>
          <p className="fb-pick-said" role="status">{busy ? (linked ? 'Saving. Copying your app’s components takes a few seconds.' : 'Saving.') : ''}</p>
          <Button onClick={onClose}>{busy ? 'Close' : 'Cancel'}</Button>
          <Button look="main" icon={Save} busy={busy} disabled={!can} onClick={() => void save()}>{taken && !isOpen ? 'Replace it' : 'Save'}</Button>
        </>
      }
    >
      <div className="fb-picks">
        <Field label="Name" value={choice.name} maxLength={100} help={help} error={error || openSaid} onChange={(name) => set({ name })} onEnter={() => !taken && void save()} />
        <section>
          {offer.tokens > 0 && (
            <Choice title="Tokens" line={choice.on.size ? 'Your designs are drawn with them, so they come along' : `All ${offer.tokens}`}>
              <Switch label="Tokens" on={tokensCome(choice)} disabled={choice.on.size > 0} onChange={(tokens) => set({ tokens })} />
            </Choice>
          )}
          {offer.rules > 0 && <Choice title="Rules" line={`All ${offer.rules}`}><Switch label="Rules" on={choice.rules} onChange={(rules) => set({ rules })} /></Choice>}
          {offer.product && <Choice title="Product description" line="Leave it out when the next project is another product"><Switch label="Product description" on={choice.product} onChange={(product) => set({ product })} /></Choice>}
        </section>
        {items.length > 0 && (
          <section>
            <header>
              <h3>Designs <span>{choice.on.size} of {items.length}</span></h3>
              <TextLink disabled={choice.on.size === items.length} onClick={() => pickAll(true)}>Pick all</TextLink>
              <TextLink disabled={!choice.on.size} onClick={() => pickAll(false)}>Pick none</TextLink>
            </header>
            {items.length > MANY && <SearchField label="Find a design" value={find} onChange={setFind} />}
            <p className="fb-pick-said" role="status">{change ? changeLine(change) : ''}</p>
            {byKind(shown).map((g) => (
              <fieldset key={g.kind}>
                <legend>{g.title}</legend>
                {g.items.map((x) => <Tick key={x.key} title={spoken(x.name)} note={bringsLine(items, x.key)} on={choice.on.has(x.key)} onChange={() => flip(x.key)} />)}
              </fieldset>
            ))}
            {!shown.length && <p>Nothing here has that name.</p>}
          </section>
        )}
      </div>
    </Dialog>
  );
}
