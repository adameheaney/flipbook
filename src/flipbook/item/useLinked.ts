import { useEffect, useState } from 'react';
import { useLive, useTools } from '../shell/context';
import type { Linked } from './linked';

export function useLinked(on: boolean) {
  const { api } = useTools();
  const { project } = useLive();
  const [linked, setLinked] = useState<Linked | null>(null);
  const [asked, ask] = useState(0);
  const { artifacts } = project!;
  useEffect(() => {
    if (!on) return;
    let here = true;
    api.get<Linked>('library').then((d) => here && setLinked(d), () => here && setLinked(null));
    return () => {
      here = false;
    };
  }, [api, artifacts, asked, on]);
  return { linked, again: async () => ask((n) => n + 1) };
}
