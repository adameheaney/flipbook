import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Kind, Run } from '../../types';
import type { VersionList } from '../../versions';
import { useLive, useTools } from '../shell/context';
import { said } from './useDoing';
import { historyOf, type HistoryRound } from './history';

const unread = (e: unknown) => (e instanceof TypeError ? 'Flipbook didn’t answer.' : said(e));

export type Past = { of: Run[]; rounds: Run[] };
export type Story = { past: Past | null; versions: VersionList | null; rounds: HistoryRound[]; failed: string; again: () => Promise<void> };

export function useStory(kind: Kind, name: string, mark: unknown): Story {
  const { api, live } = useTools();
  const { runs } = useLive();
  const tokens = String(kind) === 'tokens' && mark;
  const [past, setPast] = useState<Past | null>(null);
  const [versions, setVersions] = useState<VersionList | null>(null);
  const [failed, setFailed] = useState({ past: '', versions: '' });
  const asked = useRef({ past: 0, versions: 0 });
  const readPast = useCallback(async () => {
    const mine = ++asked.current.past;
    const of = live.get().runs;
    const { rounds } = await api.get<{ rounds: Run[] }>(`runs/past?kind=${kind}&name=${encodeURIComponent(name)}`);
    if (mine === asked.current.past) setPast({ of, rounds });
    setFailed((f) => ({ ...f, past: '' }));
  }, [api, live, kind, name]);
  const readVersions = useCallback(async () => {
    const mine = ++asked.current.versions;
    const next = await api.get<VersionList>(`versions?kind=${kind}&name=${encodeURIComponent(name)}`);
    if (mine !== asked.current.versions) return;
    setVersions((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    setFailed((f) => ({ ...f, versions: '' }));
  }, [api, kind, name]);
  useEffect(() => void readPast().catch((e) => setFailed((f) => ({ ...f, past: unread(e) }))), [readPast, runs, tokens]);
  useEffect(() => void readVersions().catch((e) => setFailed((f) => ({ ...f, versions: unread(e) }))), [readVersions, mark]);
  useEffect(() => live.onTopics((topics) => void (topics.has('runs') && readPast().catch(() => {}))), [live, readPast]);
  useEffect(
    () => () => {
      asked.current.past++;
      asked.current.versions++;
    },
    [],
  );
  const again = useCallback(async () => void (await Promise.allSettled([readPast(), readVersions()])), [readPast, readVersions]);
  const rounds = useMemo(() => historyOf(runs, past?.rounds ?? [], { kind, name }), [runs, past, kind, name]);
  return useMemo(() => ({ past, versions, rounds, failed: failed.past || failed.versions, again }), [past, versions, rounds, failed, again]);
}
