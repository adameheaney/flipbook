import { useEffect, useRef } from 'react';
import { getWorkspace } from '../api';
import { ALL_TOPICS, asksForChecks, readsProject, type Topic } from '../liveTopics.ts';
import { announceCompiled } from '../preview/compiledDesign';
import { subscribeEvents } from '../sharedEvents';
import { createFollower } from '../workspaceFollow';
import { CHECKS_CHANGED } from './renderChecks';
import { useRuns } from './runs';

const COALESCE_MS = 100;
const follower = createFollower(() => window.location.reload());

export function LiveFiles({ reload }: { reload: () => Promise<void> }) {
  const { reloadRuns } = useRuns();
  const latest = useRef({ reload, reloadRuns });
  latest.current = { reload, reloadRuns };
  useEffect(() => {
    const pending = new Set<Topic>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let chain = Promise.resolve();
    let connected = false;
    let closed = false;
    const flush = () => {
      timer = undefined;
      const topics = new Set(pending);
      pending.clear();
      chain = chain.then(async () => {
        if (closed || follower.isLeaving()) return;
        const jobs: Promise<void>[] = [];
        if (readsProject(topics)) jobs.push(latest.current.reload());
        if (asksForChecks(topics)) window.dispatchEvent(new Event(CHECKS_CHANGED));
        if (topics.has('runs')) jobs.push(latest.current.reloadRuns());
        await Promise.all(jobs).catch(() => {});
      });
    };
    const queue = (topics: Topic[]) => {
      for (const t of topics) if (ALL_TOPICS.includes(t)) pending.add(t);
      if (!pending.size) return;
      clearTimeout(timer);
      timer = setTimeout(flush, COALESCE_MS);
    };
    const off = subscribeEvents('checker', {
      onMessage(raw) {
        const data = raw as Record<string, any>;
        if (follower.isLeaving()) return;
        if (data?.workspace) return void follower.announced(data.workspace.root, () => getWorkspace<{ current?: { root?: string } }>().then((info) => info?.current?.root));
        announceCompiled(data);
        if (Array.isArray(data?.topics)) queue(data.topics);
      },
      onOpen() {
        if (connected) queue(ALL_TOPICS);
        connected = true;
      },
    });
    return () => {
      closed = true;
      clearTimeout(timer);
      off();
    };
  }, []);
  return null;
}
