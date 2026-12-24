import { useEffect, useState } from 'react';

export type Update = { version: string; url: string; news: string };
const AGAIN_MS = 5 * 60 * 1000;

export function useUpdate(): Update | null {
  const [update, setUpdate] = useState<Update | null>(null);
  useEffect(() => {
    let on = true;
    const look = async () => {
      try {
        const res = await fetch('/update');
        const { update: found } = (await res.json()) as { update: Update | null };
        if (on) setUpdate(found);
      } catch {
        return;
      }
    };
    void look();
    const timer = setInterval(() => void look(), AGAIN_MS);
    return () => {
      on = false;
      clearInterval(timer);
    };
  }, []);
  return update;
}
