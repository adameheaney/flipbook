import type { ReactNode } from 'react';
import type { Artifact, Spec } from '../../types';
import { shellOf } from '../../shells';
import { useShellHidden } from '../../shellView';
import { staleLine } from '../../status';
import { Blend, Check, Copy } from '../icons';
import { addressOf, itemPlace } from '../shell/address';
import { lookAgainAsk } from '../shell/asks';
import { useCopy, useLive, useTools } from '../shell/context';
import { spoken } from '../shell/places';
import { Button, Menu, Switch, TextLink } from '../ui';
import { go } from '../shell/useAddress';
import { COMPARE } from './compare';
import { usersOf } from './play';
import { shellRows, type ShellRow } from './shellChoice';
import { useDoing } from './useDoing';

const NOUNS = { page: 'scene', component: 'component', shell: 'app shell' };

type Props = { artifact?: Artifact; spec: Spec | null; now: boolean; design?: string; again: () => Promise<void> };

export function ItemDetails({ artifact, spec, now, design, again }: Props) {
  const { api, live } = useTools();
  const { project } = useLive();
  const copy = useCopy();
  const { busy, doing, back, undoStep } = useDoing(again);
  const [hidden, setHidden] = useShellHidden();
  const artifacts = project!.artifacts;
  const uses = (spec?.uses?.components ?? []).filter((name) => artifacts.some((a) => a.kind === 'component' && a.name === name));
  if (!artifact) return <AboutIt noun="design" holds={uses.length ? ['Parts'] : []}><Uses names={uses} /></AboutIt>;
  const { kind, name } = artifact;
  const rows = kind === 'page' ? shellRows(artifact.spec, artifacts) : [];
  const shell = kind === 'page' ? shellOf(artifact.spec, artifacts) : null;
  const within = kind === 'component' ? usersOf(artifact, artifacts).filter((a) => a.kind === 'component') : kind === 'shell' ? usersOf(artifact, artifacts) : [];
  const holds = [now && artifact.inApp && 'Your app', rows.length > 0 && (now || shell) && 'App shell', uses.length > 0 && 'Parts', within.length > 0 && 'Where it’s used'].filter((x) => typeof x === 'string');
  const move = (row: ShellRow) =>
    doing('shell', async () => {
      const { step } = await api.put<{ step?: string }>('spec', { kind, name, spec: { shell: row.shell } });
      await live.retry();
      back(row.id === 'none' ? `${spoken(name)} has no app shell now` : `${spoken(name)} sits in ${spoken(row.name)} now`, undoStep(step));
    });
  const fine = () =>
    doing('fine', async () => {
      const { step } = await api.post<{ step?: string }>('review', { kind, name });
      await live.retry();
      back('Marked as fine', undoStep(step));
    });
  return (
    <>
      {now && artifact.stale.length > 0 && (
        <section>
          <h3>Worth another look</h3>
          <p>{staleLine(artifact.stale)}</p>
          <div className="fb-side-do">
            <Button icon={Check} busy={busy === 'fine'} onClick={fine}>Looks fine</Button>
            <Button icon={Copy} onClick={() => void copy(lookAgainAsk([artifact]))}>Copy for your agent</Button>
          </div>
        </section>
      )}
      <AboutIt noun={NOUNS[kind]} holds={holds}>
        {now && artifact.inApp && (
          <section>
            <h3>In your app</h3>
            <InApp state={artifact.inApp} file={(artifact.spec.link ?? artifact.spec.builtInApp)?.file} />
            {design && (artifact.inApp === 'live' || artifact.inApp === 'standIn') && (
              <div className="fb-side-do">
                <Button icon={Blend} onClick={() => go({ ...itemPlace(kind, name)!, version: COMPARE })}>Compare with the design</Button>
              </div>
            )}
          </section>
        )}
        {rows.length > 0 && (now || shell) && (
          <section>
            <h3>App shell</h3>
            {now && (
              <Menu label="App shell" text={shell ? spoken(shell.name) : 'None'} disabled={busy === 'shell'} items={rows.map((r) => ({ id: r.id, label: r.id === 'none' ? 'None' : spoken(r.name), sub: r.id === 'none' ? 'A page with no frame' : r.follows ? 'The default. Follows it if you change it' : rows.some((o) => o.follows && o.name === r.name) ? 'Always this one, whatever the default is' : undefined, checked: r.on, run: () => !r.on && void move(r) }))} />
            )}
            {shell && (
              <div className="fb-side-switch">
                <span>Hide it while I look</span>
                <Switch label="Hide the app shell while I look" on={hidden} onChange={setHidden} />
              </div>
            )}
          </section>
        )}
        <Uses names={uses} />
        <Links title={kind === 'shell' ? 'Scenes in it' : 'Used inside'} items={within} />
      </AboutIt>
    </>
  );
}

function AboutIt({ noun, holds, children }: { noun: string; holds: string[]; children: ReactNode }) {
  if (!holds.length) return null;
  return (
    <details className="fb-aside">
      <summary>
        <b>About this {noun}</b>
        <small>{holds.join(', ')}</small>
      </summary>
      {children}
    </details>
  );
}

function InApp({ state, file }: { state: NonNullable<Artifact['inApp']>; file?: string }) {
  if (state === 'waiting') return <p>Not built yet. Ask your agent to build it, and this page will show your app’s own code.</p>;
  if (state === 'built') return <p>Built in your app: <code>{file}</code>. This is how it was designed, so later changes there don’t show here.</p>;
  if (state === 'gone') return <p>Your app no longer has <code>{file}</code>.</p>;
  if (state === 'standIn') return <p>Drawn from a stand-in for <code>{file}</code>, which your agent keeps up to date.</p>;
  return <p>Live from your app: <code>{file}</code></p>;
}

const Uses = ({ names }: { names: string[] }) => <Links title="Built from" items={names.map((name) => ({ kind: 'component', name }))} />;

const Links = ({ title, items }: { title: string; items: Pick<Artifact, 'kind' | 'name'>[] }) =>
  items.length > 0 && (
    <section>
      <h3>{title}</h3>
      <ul className="fb-links">
        {items.map(({ kind, name }) => (
          <li key={`${kind}/${name}`}>
            <TextLink href={addressOf(itemPlace(kind, name)!)}>{spoken(name)}</TextLink>
          </li>
        ))}
      </ul>
    </section>
  );
