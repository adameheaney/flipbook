import { useSyncExternalStore } from 'react';
import { useKept } from '../direction/useKept';
import { useTools } from '../shell/context';
import type { Mode } from './saved';

export const useSystems = () => {
  const { systems } = useTools();
  return { ...useKept(systems), load: systems.load };
};

export const useMode = (): Mode => {
  const { theme } = useTools();
  return useSyncExternalStore(theme.subscribe, theme.shown) === 'dark' ? 'dark' : 'light';
};
