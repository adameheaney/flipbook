import { useState } from 'react';
import { LayoutGrid, Package } from 'lucide-react';
import { Flippy } from '../shared/Flippy';
import { AgentLogo } from '../shared/AgentLogos';
import { SIZES } from '../release';
import { NAMES, type System } from './Systems';

export type Step = 'install' | 'open' | 'connect' | 'ask';
export const STEPS: Step[] = ['install', 'open', 'connect', 'ask'];
type Said = { name: string; about: string };
const INSTALL: Record<System, string> = {
  windows: 'Open the installer you downloaded, then press Install. You can change the folder and shortcuts first. Windows may warn you, because Flipbook isn’t signed yet. To go on, choose More info, then Run anyway.',
  mac: 'Open the file you downloaded and drag Flipbook into Applications.',
  linux: 'Open the installer you downloaded. If nothing happens, run sudo apt install ./Flipbook-Linux.deb in the folder it’s in.',
};
const OPEN: Record<System, string> = {
  windows: 'It’s in your Start menu.',
  mac: 'It’s in Applications. Your Mac may stop it, because Flipbook isn’t signed yet. To go on, choose Open Anyway in System Settings, under Privacy & Security.',
  linux: 'It’s with your other apps.',
};
const PLACES: Record<System, string> = { windows: 'Start menu', mac: 'Applications', linux: 'Apps' };
const CONNECT: Said = { name: 'Connect your agent', about: 'Flipbook lists the agents it finds on your computer. Press Connect, then start a new chat in yours.' };
const ASK: Said = { name: 'Ask for a screen', about: 'Say which screen, and how many designs you want. They show up in Flipbook for you to flip through.' };

export function said(of: Step, system: System): Said {
  if (of === 'install') return { name: 'Install it', about: INSTALL[system] };
  if (of === 'open') return { name: 'Open Flipbook', about: OPEN[system] };
  return of === 'connect' ? CONNECT : ASK;
}

const AGENTS = [['Claude Code', 'Claude Code'], ['Codex', 'ChatGPT'], ['Antigravity', 'Antigravity']];

export function Draw({ of, system }: { of: Step; system: System }) {
  const [on, setOn] = useState('');
  if (of === 'connect') {
    return (
      <div className="site-draw" data-of={of}>
        {AGENTS.map(([name, logo]) => <p key={name}><AgentLogo of={logo} />{name}<button type="button" aria-label={`Connect ${name}`} aria-pressed={on === name} onClick={() => setOn(on === name ? '' : name)}>{on === name ? 'Connected' : 'Connect'}</button></p>)}
      </div>
    );
  }
  return (
    <div className="site-draw" data-of={of} aria-hidden="true">
      {of === 'install' && <><p data-on=""><Package />Flipbook installer for {NAMES[system]}<span>{SIZES[system]}</span></p><p><Flippy awake={false} />Flipbook<span>Installed</span></p></>}
      {of === 'open' && <><p><LayoutGrid />{PLACES[system]}</p><p data-on=""><Flippy awake={false} />Flipbook<span>Application</span></p></>}
      {of === 'ask' && <p>&gt; Design a settings screen for my app in Flipbook. Give me three.</p>}
    </div>
  );
}
