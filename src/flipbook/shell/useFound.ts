import { useEffect, useState } from 'react';

const AGAIN_MS = 5 * 60 * 1000;

export function useFound<T>(what: 'update' | 'news'): T | null | undefined {
  const [found, setFound] = useState<T | null>();
  useEffect(() => {
    let on = true;
    const look = async () => {
      try {
        const res = await fetch(`/${what}`);
        const answer = (await res.json()) as Record<string, T | null>;
        if (on) setFound(answer[what] ?? null);
      } catch {
        if (on) setFound((was) => was ?? null);
      }
    };
    void look();
    const timer = setInterval(() => void look(), AGAIN_MS);
    return () => {
      on = false;
      clearInterval(timer);
    };
  }, [what]);
  return found;
}
