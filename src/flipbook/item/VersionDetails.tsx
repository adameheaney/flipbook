import { useState } from 'react';
import type { ReactNode } from 'react';
import type { Kind, Run } from '../../types';
import { changeLines, type Version } from '../../versions';
import { Pencil } from '../icons';
import { addressOf, placeOfRound } from '../shell/address';
import { useTools } from '../shell/context';
import { AgentApproved } from './AgentApproved';
import { Button, Dialog, Field, Segments, TextLink } from '../ui';
import { plainLabel, versionSays, versionTitle } from './history';
import { said } from './useDoing';

type Props = { kind: Kind; name: string; version: Version; versions: Version[]; runs: Run[]; then: boolean; setThen: (on: boolean) => void; again: () => Promise<void>; useLook?: () => void; busy: boolean; children: ReactNode };

export function VersionDetails({ kind, name, version, versions, runs, then, setThen, again, useLook, busy, children }: Props) {
  const { api, toasts } = useTools();
  const [naming, setNaming] = useState<string | null>(null);
  const round = runs.find((r) => r.id === version.source.run);
  const parent = versions.find((v) => v.id === version.parent);
  const lines = changeLines(version.changes);
  const save = async () => {
    try {
      await api.post('versions/label', { kind, name, id: version.id, title: naming!.trim() });
      await again();
      setNaming(null);
    } catch (e) {
      toasts.show({ text: said(e), bad: true });
    }
  };
  return (
    <>
      <h2>{versionTitle(version)}</h2>
      <p>
        {`Version ${version.n}. ${version.title && version.source.type !== 'restore' ? `${plainLabel(version.label)}. ` : ''}${versionSays(version)}.`}
        {round && (
          <>
            {' '}
            <TextLink href={addressOf(placeOfRound(round))}>See its round</TextLink>
          </>
        )}
      </p>
      <div className="fb-side-do">
        <Button icon={Pencil} onClick={() => setNaming(version.title ?? '')}>{version.title ? 'Rename version' : 'Name version'}</Button>
      </div>
      {version.request && (
        <section>
          <h3>What you asked for</h3>
          <p className="fb-request">{version.request}</p>
        </section>
      )}
      <AgentApproved run={round} variant={version.source.variant} />
      {lines.length > 0 && (
        <section>
          <h3>{parent ? `What changed from version ${parent.n}` : 'What changed'}</h3>
          <ul className="fb-changes">
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </section>
      )}
      {children}
      {version.tokensAt && !version.tokensAt.live && (
        <section>
          <h3>Draw it with</h3>
          <Segments label="Draw it with" value={then ? 'then' : 'now'} onChange={(v) => setThen(v === 'then')} options={[{ id: 'now', label: 'Today’s tokens' }, { id: 'then', label: 'The tokens it had' }]} />
        </section>
      )}
      {useLook && (
        <section>
          <h3>Only want how it looked?</h3>
          <p>This brings back its code and tuning, and keeps the examples you have today.</p>
          <div className="fb-side-do">
            <Button busy={busy} onClick={useLook}>Use only the look</Button>
          </div>
        </section>
      )}
      <Dialog open={naming !== null} title={`Name version ${version.n}`} onClose={() => setNaming(null)} actions={
        <>
          <Button onClick={() => setNaming(null)}>Cancel</Button>
          <Button look="main" onClick={save}>Save</Button>
        </>
      }>
        <Field label="Name" value={naming ?? ''} onChange={setNaming} onEnter={save} maxLength={60} help="So you can find it again. Leave it empty to take the name off." />
      </Dialog>
    </>
  );
}
