import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from '../api';
import { RenderChecks, runAsChecker } from './renderChecks';
import { leaveDesignsStuck } from '../designs/client';
import { shareStructure } from '../shareStructure';
import { RunsProvider } from './runs';
import type { Project } from '../types';
import { LiveFiles } from './LiveFiles';
import { TokenRoundChecks } from './TokenRoundChecks';

const TRY_AGAIN_MS = 3_000;
const nowhere = () => {};

function ChecksPage() {
  const [project, setProject] = useState<Project | null>(null);
  const reload = useCallback(async () => {
    const next = await api<Project>('GET', 'project');
    setProject((prev) => shareStructure(prev, next));
  }, []);
  useEffect(() => {
    if (project) return;
    const load = () => void reload().catch(nowhere);
    load();
    const timer = setInterval(load, TRY_AGAIN_MS);
    return () => clearInterval(timer);
  }, [project, reload]);
  return (
    <RunsProvider>
      <LiveFiles reload={reload} />
      <RenderChecks project={project} />
      <TokenRoundChecks project={project} />
    </RunsProvider>
  );
}

leaveDesignsStuck();
runAsChecker(new URLSearchParams(window.location.search).get('id') || 'none');
createRoot(document.getElementById('root')!).render(<ChecksPage />);
