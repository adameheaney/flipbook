import { useEffect, useState } from 'react';

const KEY = 'studio.shellHidden';
const CHANGED = 'studio:shell-view';

export function shellHidden(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function useShellHidden(): [boolean, (hidden: boolean) => void] {
  const [value, setValue] = useState(shellHidden);
  useEffect(() => {
    const on = () => setValue(shellHidden());
    window.addEventListener(CHANGED, on);
    return () => window.removeEventListener(CHANGED, on);
  }, []);
  const set = (hidden: boolean) => {
    try {
      localStorage.setItem(KEY, hidden ? '1' : '0');
    } catch {
    }
    window.dispatchEvent(new Event(CHANGED));
  };
  return [value, set];
}
