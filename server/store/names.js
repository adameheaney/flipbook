import path from 'node:path';
import { ITEM_KINDS, dirOf } from '../kinds.js';
import { getRoot, HttpError } from './root.js';

export const KIND_DIR = Object.fromEntries(ITEM_KINDS.map((k) => [k, dirOf(k)]));
export const RENDERED = 'rendered';
export const NAME_RE = /^[A-Z][A-Za-z0-9]*$/;
export const RUN_RE = /^[a-z0-9-]+$/;
export const FLOW_DIR = 'flows';
export const FLOW_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const VARIANT_LETTERS = 'abcd';
const VARIANT_RE = /^[1-6]?[a-d]$/;
export const VARIANT_ID_RE = VARIANT_RE;

export function checkName(name) {
  if (!NAME_RE.test(name || '')) throw new HttpError(400, 'Name must be PascalCase letters and digits, e.g. "DataTable".');
  return name;
}

const MOST_NAME = 60;
const DEVICE = /^(?:con|prn|aux|nul|com\d|lpt\d)$/i;

export function checkNewName(name) {
  checkName(name);
  if (name.length > MOST_NAME) throw new HttpError(400, `Keep the name to ${MOST_NAME} letters or fewer.`);
  if (DEVICE.test(name)) throw new HttpError(400, `Windows keeps the name ${name} for itself, so it cannot be a folder. Choose another one.`);
  return name;
}

export function checkKind(kind) {
  if (!KIND_DIR[kind]) throw new HttpError(400, 'Unknown kind.');
  return kind;
}

export const artifactDir = (kind, name) => path.join(getRoot(), KIND_DIR[checkKind(kind)], checkName(name));

export function variantDir(runId, variant) {
  if (!RUN_RE.test(runId || '') || !VARIANT_RE.test(variant || '')) throw new HttpError(400, 'Bad run or variant id.');
  return path.join(getRoot(), 'runs', runId, variant);
}

export function checkRunId(id) {
  if (!RUN_RE.test(id || '')) throw new HttpError(400, 'Bad run id.');
  return id;
}
