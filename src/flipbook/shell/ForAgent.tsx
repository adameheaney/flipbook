import { useSyncExternalStore } from 'react';
import { Copy, SquareArrowOutUpRight } from '../icons';
import { Button, type ButtonProps } from '../ui';
import { placeOf } from './address';
import { agentLabel, appOf, copiedLine } from './agentApps';
import { useCopy, useTools } from './context';
import { inDesktop } from './desktop';
import { go } from './useAddress';

function openApp(link: string) {
  if (inDesktop()) return void window.open(link);
  const a = document.createElement('a');
  a.href = link;
  a.click();
}

export function useAgentApp() {
  const { agentApp } = useTools();
  return appOf(useSyncExternalStore(agentApp.subscribe, agentApp.get));
}

export function useToAgent() {
  const { agentApp } = useTools();
  const copy = useCopy();
  return async (text: string, then?: string) => {
    const app = appOf(agentApp.get());
    const choose = agentApp.get() ? undefined : { label: 'Choose an app to open', run: () => go(placeOf('settings', { tab: 'agent' })) };
    const copied = await copy(text, copiedLine(app, then), choose);
    if (copied && app) openApp(app.link);
    return copied;
  };
}

export function ForAgent({ children, ...rest }: Omit<ButtonProps, 'icon' | 'children'> & { children?: string }) {
  const app = useAgentApp();
  return <Button {...rest} icon={app ? SquareArrowOutUpRight : Copy}>{children ?? agentLabel(app)}</Button>;
}
