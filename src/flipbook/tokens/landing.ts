import { placeOf } from '../shell/address';
import { go } from '../shell/useAddress';
import { sheetOf } from './sheets';

export const landing = { token: '', version: '' };

const hears = new Set<(path: string) => void>();
export function onToken(fn: (path: string) => void) {
  hears.add(fn);
  return () => {
    hears.delete(fn);
  };
}

export function goToToken(path: string) {
  landing.token = path;
  hears.forEach((fn) => fn(path));
  go(placeOf('system', { tab: 'tokens', item: sheetOf(path) }));
}

export function goToTokens(version = '') {
  landing.version = version;
  go(placeOf('system', { tab: 'tokens', item: 'color' }));
}
