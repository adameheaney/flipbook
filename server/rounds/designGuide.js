import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import * as H from '../history/history.js';
import { PROJECT } from '../packagePaths.js';

export const DESIGN_GUIDE_FILE = 'design-guide.md';
export const DESIGN_GUIDE_LIMIT = 8000;
export const COPY_LABEL = 'Copy the design guide into the workspace';

const builtIn = () => fs.readFileSync(path.join(PROJECT, 'server', 'rounds', 'designGuide.md'), 'utf8').trim();
const workspaceFile = () => path.join(S.getRoot(), DESIGN_GUIDE_FILE);

export function designGuide() {
  const on = S.readConfig().designGuide !== false;
  const own = (S.readText(workspaceFile()) ?? '').trim().slice(0, DESIGN_GUIDE_LIMIT);
  if (own) return { on, source: 'workspace', text: own, file: DESIGN_GUIDE_FILE };
  return { on, source: 'built-in', text: builtIn(), file: null };
}

export function setDesignGuideOn(on) {
  const { designGuide: _was, ...rest } = S.readConfig();
  S.saveConfig(on ? rest : { ...rest, designGuide: false });
  return designGuide();
}

export async function copyDesignGuideToWorkspace(options) {
  const file = workspaceFile();
  if ((S.readText(file) ?? '').trim()) throw new S.HttpError(409, `${DESIGN_GUIDE_FILE} is already in the workspace. Edit that file, or delete it to go back to Flipbook's own guide.`);
  await H.track(COPY_LABEL, () => {
    S.writeText(file, builtIn() + '\n');
    S.noteMarkdown(file);
  }, [], options);
  return designGuide();
}
