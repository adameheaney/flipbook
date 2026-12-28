import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { Asterisk, Check, Copy, ExternalLink, Orbit, SquareTerminal } from '../icons';
import { said } from '../item/useDoing';
import { useCopy, useTools } from '../shell/context';
import { TryAgain } from '../shell/States';
import { Button, TextLink, type Icon } from '../ui';
import { failed } from '../ui/failed';
import { SITES, anyInstalled, connectorText, inOtherCopy, noAgent, rowOf, signedIn, type Agent, type AgentId, type Doing } from './connect';

const FACES: Record<AgentId, Icon> = { 'claude-code': Asterisk, codex: SquareTerminal, antigravity: Orbit };
const EVERY = 4000;

export function useAgents(on = true, often = true) {
  const { agents, live } = useTools();
  const now = useSyncExternalStore(agents.subscribe, agents.get);
  useEffect(() => {
    if (!on) return;
    const look = () => void (document.visibilityState === 'visible' && agents.load());
    void agents.load();
    const every = often ? setInterval(look, EVERY) : undefined;
    const off = live.onAgent(({ status, link }) => void ((status || link) && look()));
    window.addEventListener('focus', look);
    return () => {
      clearInterval(every);
      off();
      window.removeEventListener('focus', look);
    };
  }, [agents, live, on, often]);
  return now;
}

const Waiting = () => <i className="fb-agent-wait" aria-hidden="true" />;

export function Agents() {
  const { api, agents, toasts } = useTools();
  const copy = useCopy();
  const { data, error } = useAgents();
  const [doing, setDoing] = useState<Partial<Record<AgentId, Doing>>>({});
  const [other, setOther] = useState(false);
  const mark = (id: AgentId, to: Doing | undefined) => setDoing((d) => ({ ...d, [id]: to }));
  if (!data) {
    if (!error) return <p className="fb-agents-look" role="status"><Waiting />Looking for agents on this computer</p>;
    return (
      <div className="fb-agents-look" role="alert">
        <p>Flipbook couldn’t look for agents. {error}</p>
        <TryAgain then={agents.load} />
      </div>
    );
  }
  const send = async (a: Agent, replace: boolean) => {
    mark(a.id, { what: 'adding' });
    try {
      const { agent } = await api.post<{ agent: Agent }>('agents/connect', { id: a.id, replace });
      await agents.load();
      mark(a.id, agent.connected ? { what: 'added' } : { what: 'failed', said: `It said yes, but Flipbook isn’t in its settings yet. Run this in a terminal instead: ${a.command}` });
    } catch (e) {
      await agents.load();
      mark(a.id, { what: 'failed', said: e instanceof TypeError ? 'Flipbook didn’t answer. Try again in a moment.' : said(e) });
    }
  };
  const drop = async (a: Agent) => {
    mark(a.id, { what: 'removing' });
    try {
      await api.post('agents/disconnect', { id: a.id });
      await agents.load();
      toasts.show({ text: `Took Flipbook out of ${a.name}`, action: { label: 'Undo', run: () => void send(a, false) } });
    } catch (e) {
      await agents.load();
      toasts.show(failed(e, () => void drop(a)));
    }
    mark(a.id, undefined);
  };
  const stop = async () => {
    try {
      await api.post('agents/link/stop', {});
    } catch (e) {
      toasts.show({ text: said(e), bad: true });
    }
    await agents.load();
  };
  const linking = data.link?.state === 'working' ? data.link.agent : '';
  const best = noAgent(data) ? (inOtherCopy(data) ?? data.agents.find((a) => a.installed))?.id : undefined;
  const act = (a: Agent, { does, at }: ReturnType<typeof rowOf>): ReactNode => {
    if (does === 'get') return <a className="fb-btn" data-look="plain" data-size="md" href={SITES[a.id]} target="_blank" rel="noreferrer"><ExternalLink aria-hidden />Get it</a>;
    if (does === 'disconnect') return <span className="fb-agent-do">{at === 'added' && <Waiting />}<TextLink onClick={() => void drop(a)} aria-label={`Disconnect ${a.name}`}>Disconnect</TextLink></span>;
    if (does === 'stop') return <TextLink onClick={() => void stop()} aria-label={`Stop ${a.name} linking your app`}>Stop</TextLink>;
    if (!does) return <Waiting />;
    return (
      <Button look={a.id === best || at === 'failed' ? 'main' : 'plain'} aria-label={`${at === 'failed' ? 'Try again with' : 'Connect'} ${a.name}`} onClick={() => void send(a, does === 'replace')}>
        {at === 'failed' ? 'Try again' : 'Connect'}
      </Button>
    );
  };
  const address = data.connector ? connectorText(data.connector) : `${window.location.origin}/mcp`;
  const client = data.status.heard > 0 ? data.status.client?.name : '';
  const stranger = client && !data.agents.some((a) => a.active) ? client : '';
  return (
    <div className="fb-agents" data-ground="gray">
      <ul>
        {data.agents.map((a) => {
          const row = rowOf(a, doing[a.id], a.id === best, linking === a.id);
          const Face = row.at === 'hello' ? Check : FACES[a.id];
          return (
            <li key={a.id} data-at={row.at}>
              <span className="fb-agent-face"><Face aria-hidden /></span>
              <div role={row.at === 'failed' ? 'alert' : 'status'}>
                <b>{a.name}</b>
                <span>{[row.line, signedIn(a, row)].filter(Boolean).join(' · ')}</span>
              </div>
              {act(a, row)}
            </li>
          );
        })}
        {stranger && (
          <li data-at="hello">
            <span className="fb-agent-face"><Check aria-hidden /></span>
            <div role="status">
              <b>{stranger}</b>
              <span>Connected</span>
            </div>
          </li>
        )}
      </ul>
      {other ? (
        <div className="fb-agents-other">
          <p>{data.connector ? 'Add this as an MCP server in your agent’s settings.' : 'Add this address as an MCP server in your agent’s settings.'}</p>
          <div className="fb-line" data-many={data.connector ? '' : undefined}>
            <code>{address}</code>
            <Button icon={Copy} onClick={() => void copy(address, data.connector ? 'Settings copied' : 'Address copied')}>Copy</Button>
          </div>
        </div>
      ) : (
        <p className="fb-agents-note">
          {anyInstalled(data) ? 'Connect adds Flipbook to that agent’s own settings, and nothing else.' : 'It shows up here by itself once installed.'} <TextLink onClick={() => setOther(true)}>Use a different agent</TextLink>
        </p>
      )}
    </div>
  );
}
