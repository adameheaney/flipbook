import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '../api';
import { mergeRuns, type RunsAnswer } from '../liveData';
import { shareStructure } from '../shareStructure';
import type { Run } from '../types';

const POLL_MS = 5000;
const RunsCtx = createContext<{ runs: Run[]; loaded: boolean; reloadRuns: () => Promise<void> } | null>(null);

export function useRuns() {
  const value = useContext(RunsCtx);
  if (!value) throw new Error('useRuns needs RunsProvider');
  return value;
}

export function RunsProvider({ children }: { children: ReactNode }) {
  const [runs, setRuns] = useState<Run[]>([]);
  const [loaded, setLoaded] = useState(false);
  const now = useRef<Run[]>([]);
  const version = useRef('');
  const heardAt = useRef(0);
  const queue = useRef<{ running: Promise<void> | null; next: Promise<void> | null }>({ running: null, next: null });

  const read = useCallback(async (): Promise<void> => {
    const since = version.current;
    const answer = await api<RunsAnswer>('GET', since ? `runs?since=${encodeURIComponent(since)}` : 'runs');
    const next = mergeRuns(now.current, answer);
    if (next === null) {
      version.current = '';
      return since ? read() : undefined;
    }
    version.current = answer.version || '';
    setLoaded(true);
    if (next === now.current) return;
    now.current = next;
    setRuns((before) => shareStructure(before, next));
  }, []);
  const inTurn = useCallback((): Promise<void> => {
    const q = queue.current;
    if (!q.running) {
      q.running = read()
        .catch(() => {})
        .finally(() => {
          q.running = null;
        });
      return q.running;
    }
    q.next ??= q.running.then(() => {
      q.next = null;
      return inTurn();
    });
    return q.next;
  }, [read]);
  const reloadRuns = useCallback(() => {
    heardAt.current = Date.now();
    return inTurn();
  }, [inTurn]);
  useEffect(() => void reloadRuns(), [reloadRuns]);

  const writing = runs.some((r) => r.variants.some((v) => v.status === 'generating'));
  useEffect(() => {
    if (!writing) return;
    const slow = setInterval(() => {
      if (Date.now() - heardAt.current >= POLL_MS) void inTurn();
    }, POLL_MS);
    return () => clearInterval(slow);
  }, [writing, inTurn]);

  return <RunsCtx.Provider value={{ runs, loaded, reloadRuns }}>{children}</RunsCtx.Provider>;
}
