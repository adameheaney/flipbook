import path from 'node:path';
import { scanRepo } from './scan.js';
import { walkTree } from './walk.js';

const MOST_CODE_TO_CHECK = 1500;
const FEW_NAMES = 5;

const hasCode = (code, packages) => code > 0 || packages > 0;

const byUsage = (scan) => (scan?.components ?? []).filter((c) => c.role === 'component').sort((a, b) => b.usage - a.usage || a.name.localeCompare(b.name));

export function repoOverview(repo) {
  if (!repo) return null;
  const scan = scanRepo(repo);
  const components = byUsage(scan);
  return {
    name: path.basename(repo) || repo,
    componentCount: components.length,
    components: components.slice(0, 40).map((c) => ({ name: c.name, path: c.file })),
    customProperties: scan?.counts.customProperties ?? 0,
    repoLike: Boolean(scan && hasCode(scan.counts.code, scan.counts.packages)),
  };
}

export function repoGlance(folder, { most = MOST_CODE_TO_CHECK } = {}) {
  const tree = walkTree(folder);
  const repoLike = hasCode(tree.code.length, tree.pkgs.length);
  if (tree.truncated || tree.code.length > most) return { repoLike, componentCount: null, components: [], tooBig: true };
  if (!tree.code.length) return { repoLike, componentCount: 0, components: [], tooBig: false };
  const components = byUsage(scanRepo(folder));
  return { repoLike, componentCount: components.length, components: components.slice(0, FEW_NAMES).map((c) => c.name), tooBig: false };
}
