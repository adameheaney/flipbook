import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { addressOf, fromToday, parsePlace, type Place } from './address';

export function go(place: Place, { replace = false } = {}) {
  const hash = addressOf(place);
  if (window.location.hash === hash) return;
  window.history[replace ? 'replaceState' : 'pushState'](null, '', hash);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

const subscribe = (fn: () => void) => {
  window.addEventListener('hashchange', fn);
  window.addEventListener('popstate', fn);
  return () => {
    window.removeEventListener('hashchange', fn);
    window.removeEventListener('popstate', fn);
  };
};

export const useHash = () => useSyncExternalStore(subscribe, () => window.location.hash);

export function useAddress(onUnknown: (what: string, place: Place) => void): Place {
  const hash = useHash();
  const { place, unknown } = useMemo(() => {
    const read = parsePlace(hash);
    const old = read.unknown ? fromToday(hash) : null;
    return old ? { place: old, unknown: '' } : read;
  }, [hash]);
  useEffect(() => {
    if (!hash || hash === addressOf(place)) return;
    if (unknown) onUnknown(unknown, place);
    go(place, { replace: true });
  }, [hash, place, unknown, onUnknown]);
  return place;
}
