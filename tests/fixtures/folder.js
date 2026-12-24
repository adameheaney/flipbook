import fs from 'node:fs';
import path from 'node:path';
import * as S from '../../server/store.js';
import { sampleFiles } from './sample.js';

export function putFolder(runId, variant, files, spec) {
  const dir = S.variantDir(runId, variant);
  fs.mkdirSync(dir, { recursive: true });
  for (const [file, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, file), text);
  if (spec !== undefined) fs.writeFileSync(path.join(dir, 'spec.json'), typeof spec === 'string' ? spec : JSON.stringify(spec, null, 2));
  return dir;
}

export function putSample(runId, variant, name, index = 0, kind = 'component') {
  const made = sampleFiles(name, index, false, kind);
  putFolder(runId, variant, made.files, made.spec);
  return made;
}

export function emptyFolder(runId, variant) {
  const dir = S.variantDir(runId, variant);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function putTokens(runId, variant, patch, showcase) {
  const dir = S.variantDir(runId, variant);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'tokens.json'), typeof patch === 'string' ? patch : JSON.stringify(patch, null, 2));
  if (showcase !== undefined) fs.writeFileSync(path.join(dir, 'showcase.txt'), showcase);
  return dir;
}
