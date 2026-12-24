import fs from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../store.js';

export function builtState({ hasCode, spec }, repo = repoRoot()) {
  if (!repo || !hasCode) return null;
  if (!spec.link && spec.builtInApp) return 'built';
  if (!spec.link) return spec.status === 'approved' && spec.approvedFrom ? 'waiting' : null;
  if (!fs.existsSync(path.join(repo, spec.link.file))) return 'gone';
  return /\.[cm]?[jt]sx?$/.test(spec.link.file) ? 'live' : 'standIn';
}
