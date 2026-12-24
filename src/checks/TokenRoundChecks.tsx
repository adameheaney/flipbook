import { useEffect } from 'react';
import { useRuns } from './runs';
import { queueTokenChecks } from './renderChecks';
import { shellPreviewKey } from '../shells';
import { itemDrawKey } from '../tokenShowcase';
import type { Project, ShowcaseEntry } from '../types';

export function TokenRoundChecks({ project }: { project: Project | null }) {
  const { runs } = useRuns();
  const tokens = project?.tokens.hash || '';
  const dark = Boolean(project?.tokens.flat.some((t) => t.dark !== undefined));
  const artifacts = project?.artifacts;
  useEffect(() => {
    if (!tokens || !artifacts) return;
    const drawnOf = (e: ShowcaseEntry) => {
      const item = artifacts.find((a) => a.kind === e.kind && a.name === e.name);
      return item ? itemDrawKey(item.spec, shellPreviewKey(item.spec, artifacts, item.kind)) : 'missing';
    };
    queueTokenChecks(runs, { tokens, drawnOf }, dark);
  }, [runs, tokens, dark, artifacts]);
  return null;
}
