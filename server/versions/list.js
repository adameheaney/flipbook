import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { ITEM_KINDS, isWide, kindOfDir } from '../kinds.js';
import { screenOf } from '../screens.js';
import { fontsOf } from '../fonts.js';
import { removeInside } from '../paths.js';
import { FOUNDATIONS, indexFile, refuseDamaged, VERSION_PICK, NAME_RE, isItem, checkKind, checkId, kindDir, versionDir, exists, current, blobFile, filesOf, materialize, sweep, parse, readIndex, writeIndex, byId } from './files.js';
import { clip, changesBetween, inWords, telling, sameCode, without } from './changes.js';
import { maybeKept, add, runOf, requestOf, approvedLabel, sync } from './sync.js';
import { personExamples, withMarks } from '../rounds/personExamples.js';

export function removeVersion(kind, name, id) {
  sync(kind, name);
  const { index, version } = known(kind, name, id);
  if (index.head === version.id) throw new S.HttpError(400, `Version ${version.n} is the current one. Restore another version first.`);
  index.versions = index.versions.filter((v) => v.id !== version.id);
  for (const v of index.versions) if (v.parent === version.id) v.parent = version.parent;
  writeIndex(kind, name, index);
  removeInside(S.getRoot(), versionDir(kind, name, id));
  S.forgetTree(versionDir(kind, name, id));
  S.logDecision({ action: 'version-deleted', kind, name, version: version.n });
  return { ok: true, n: version.n, ...sweep() };
}

const shown = (index) =>
  index.versions
    .map((v) => ({ ...v, live: v.id === index.head }))
    .sort((a, b) => b.n - a.n);

const specMemo = new Map();
function specOf(version) {
  const hash = version?.files?.['spec.json'];
  if (!hash) return null;
  if (!specMemo.has(hash)) {
    if (specMemo.size > 400) specMemo.clear();
    specMemo.set(hash, parse(S.readText(blobFile(hash, 'spec.json')) || 'null', null));
  }
  return specMemo.get(hash);
}

function behind(index) {
  const seen = new Set();
  let version = byId(index, index.head);
  if (!specOf(version)?.link) return null;
  while (version && specOf(version)?.link && !seen.has(version.id)) {
    seen.add(version.id);
    if (version.design) return byId(index, version.design);
    const from = version.source?.type === 'restore' ? version.source.version : version.parent;
    version = from ? byId(index, from) : null;
  }
  return version && !seen.has(version.id) ? version : null;
}

export function builtFrom(kind, name, design) {
  const index = sync(kind, name);
  const head = index && byId(index, index.head);
  if (!head || !design || head.id === design) return;
  head.design = design;
  writeIndex(kind, name, index);
}

export const exampleIds = (spec) => [spec?.examples, spec?.states].flatMap((list) => (Array.isArray(list) ? list : [])).map((x) => x?.id).filter(Boolean);

export function designBehind(kind, name) {
  const index = sync(kind, name);
  const version = index && behind(index);
  return version ? { id: version.id, n: version.n, dir: path.relative(S.getRoot(), versionDir(kind, name, version.id)).replaceAll('\\', '/'), examples: exampleIds(specOf(version)) } : null;
}

function lookRestorable(version, head) {
  if (!head || version.id === head.id || sameCode(version, head)) return false;
  const a = specOf(version);
  const b = specOf(head);
  if (!a || !b || JSON.stringify(a.props || []) !== JSON.stringify(b.props || [])) return false;
  return without(a, ['knobs']) !== without(b, ['knobs']);
}

function tokensOf(version, tokens) {
  const at = tokens?.versions?.length ? byId(tokens, version.tokens || '') : null;
  return at ? { id: at.id, n: at.n, live: at.id === tokens.head } : null;
}

export function list(kind, name) {
  const index = sync(kind, name);
  if (!index) {
    refuseDamaged(kind, name);
    const before = maybeKept(kind, name);
    if (before) S.refuseUnreadable(before, S.isVersions);
    if (exists(indexFile(kind, name))) throw new S.HttpError(409, 'Flipbook could not open the files of an earlier version. Another program may hold them. Try again in a moment.');
  }
  const versions = index ? shown(index) : [];
  if (isItem(kind)) {
    const head = byId(index || { versions: [] }, index?.head);
    const tokens = versions.length ? sync('tokens', 'tokens') : null;
    for (const v of versions) {
      const spec = specOf(v);
      v.view = telling(spec, specOf(byId(index, v.parent)), specOf(index.versions.filter((x) => x.parent === v.id).sort((a, b) => b.n - a.n)[0]));
      v.lookOnly = lookRestorable(v, head);
      v.size = isWide(kind) ? screenOf(spec) : undefined;
      v.tokensAt = tokensOf(v, tokens);
      v.label = inWords(v.label, spec?.knobs);
      v.changes = (v.changes || []).map((c) => inWords(c, spec?.knobs));
      if (v.source?.type === 'approved' && (/^Approved variant [A-H]\b/.test(v.label) || !v.request)) {
        const run = runOf(v.source.run);
        const tuned = /, tuned (.+)$/.exec(v.label)?.[1];
        if (run && /^Approved variant [A-H]\b/.test(v.label)) v.label = approvedLabel(run, v.source.variant, tuned ? [tuned] : []);
        if (run && !v.request) v.request = requestOf(run);
      }
    }
    const count = new Map();
    for (const v of versions) if (v.source?.type === 'approved') count.set(v.label, (count.get(v.label) || 0) + 1);
    for (const v of versions) if (v.source?.type === 'approved' && count.get(v.label) > 1 && v.request) v.label = `${v.label}: ${clip(v.request, 48)}`;
  }
  const design = index && isItem(kind) ? behind(index) : null;
  return { head: index?.head || null, versions, ...(design ? { design: design.id } : {}) };
}

const tokensAt = (id) => parse(filesOf(known('tokens', 'tokens', id).version)['tokens.json'] ?? '{}', {});

export const fontsAt = (id) => fontsOf(tokensAt(id));

export const tokensFlatAt = (id) => S.flattenTokens(tokensAt(id));

export function tokensCssAt(id) {
  const raw = tokensAt(id);
  return S.tokensCss(S.flattenTokens(raw), fontsOf(raw), `/api/fonts/at/${id}`);
}

function known(kind, name, id) {
  refuseDamaged(kind, name);
  const index = readIndex(kind, name);
  const version = index && byId(index, checkId(id));
  if (!version) throw new S.HttpError(404, 'That version does not exist.');
  return { index, version };
}

export const versionFiles = (kind, name, id) => ({ ...filesOf(known(kind, name, id).version) });

export function filesAt(dir) {
  const m = /^versions\/\.view\/(\w+)\/([A-Z][A-Za-z0-9]*)\/(v[0-9]+)$/.exec(String(dir || ''));
  const kind = m && kindOfDir(m[1]);
  if (!kind) throw new S.HttpError(400, 'Bad version path.');
  const at = materialize(kind, m[2], known(kind, m[2], m[3]).version);
  return { spec: S.readJson(path.join(at, 'spec.json'), null), files: S.readCode(at) };
}

export function diff(kind, name, from, to) {
  checkKind(kind);
  const side = (id) => {
    if (id === 'current') return current(kind, name) || {};
    return filesOf(known(kind, name, id).version);
  };
  return { changes: changesBetween(kind, name, side(from), side(to)) };
}

export function named() {
  const out = [];
  const take = (kind, name) => {
    const index = readIndex(kind, name);
    for (const v of index?.versions || []) if (v.title || v.star) out.push({ kind, name, id: v.id, n: v.n, title: v.title || '', star: Boolean(v.star), label: v.label, at: v.at, live: v.id === index.head });
  };
  for (const kind of FOUNDATIONS) take(kind, kind);
  for (const kind of ITEM_KINDS) {
    let names = [];
    try {
      names = fs.readdirSync(kindDir(kind));
    } catch {
      continue;
    }
    for (const name of names) if (NAME_RE.test(name) && exists(path.join(S.artifactDir(kind, name), 'spec.json'))) take(kind, name);
  }
  return out;
}

export function label(kind, name, id, { title, star } = {}) {
  sync(kind, name);
  const { index, version } = known(kind, name, id);
  if (title !== undefined) {
    const clean = clip(title, 60);
    if (clean) version.title = clean;
    else delete version.title;
  }
  if (star !== undefined) {
    if (star) version.star = true;
    else delete version.star;
  }
  writeIndex(kind, name, index);
  return { ok: true };
}

export function restore(kind, name, id, { part = 'all' } = {}) {
  sync(kind, name);
  const { index, version } = known(kind, name, id);
  if (Object.keys(filesOf(version)).length < Object.keys(version.files || {}).length) throw new S.HttpError(409, `Part of version ${version.n} is missing from versions/blobs, so it cannot come back whole. Nothing was changed.`);
  if (index.head === version.id && kind === 'tokens' && S.getTokens().broken) {
    S.saveTokens(parse(filesOf(version)['tokens.json'], {}), { replaceBroken: true });
    return { ok: true, id: version.id, n: version.n, from: version.n };
  }
  if (index.head === version.id) throw new S.HttpError(400, `Version ${version.n} is already the current one.`);
  if (part === 'look') return restoreLook(kind, name, index, version);
  const files = filesOf(version);
  if (kind === 'tokens') S.saveTokens(parse(files['tokens.json'], {}), { replaceBroken: true });
  else if (kind === 'rules') S.restoreStandards(parse(files['standards.json'], []));
  else if (kind === 'product') S.saveProduct(files['product.md'] ?? '');
  else if (kind === 'design-brief') S.saveDesignBrief(files['design-brief.md'] ?? '');
  else {
    const dest = S.artifactDir(kind, name);
    S.refuseOutside(dest);
    const now = S.readJson(path.join(dest, 'spec.json'), null);
    if (!now) throw new S.HttpError(404, `${name} not found.`);
    const { 'spec.json': _spec, ...code } = files;
    S.replaceCode(dest, code);
    const { default: isDefault, contentWidths } = now;
    const { group: _versionGroup, ...old } = parse(files['spec.json'], {});
    const design = withMarks(old, Object.keys({ ...personExamples(old), ...personExamples(now) }));
    S.saveSpec(kind, name, { ...design, ...S.keptGroup(now), ...(version.kept || {}), ...(version.kept?.builtAgainst ? { builtAgainst: S.withoutBefore(version.kept.builtAgainst) } : {}), ...(isDefault !== undefined ? { default: isDefault } : {}), ...(contentWidths ? { contentWidths } : {}) });
  }
  const written = current(kind, name);
  const title = version.title ? ` (${version.title})` : '';
  const entry = add(kind, name, index, written, { label: `Restored version ${version.n}${title}`, source: { type: 'restore', version: version.id, ...(version.source?.run ? { run: version.source.run, variant: version.source.variant } : {}) }, note: version.label });
  writeIndex(kind, name, index);
  S.logDecision({ action: 'version-restored', kind, name, version: version.n, as: entry.n, ...(version.title ? { title: version.title } : {}) });
  return { ok: true, id: entry.id, n: entry.n, from: version.n };
}

function restoreLook(kind, name, index, version) {
  if (!isItem(kind)) throw new S.HttpError(400, 'Only a component or scene has a look to restore.');
  if (!lookRestorable(version, byId(index, index.head))) throw new S.HttpError(400, `Only the look of version ${version.n} cannot be restored: it takes other props than the current design, or its look is already the current one.`);
  const files = filesOf(version);
  const dest = S.artifactDir(kind, name);
  S.refuseOutside(dest);
  const now = S.readJson(path.join(dest, 'spec.json'), null);
  if (!now) throw new S.HttpError(404, `${name} not found.`);
  const { 'spec.json': _spec, ...code } = files;
  S.replaceCode(dest, code);
  const old = parse(files['spec.json'], {});
  const { knobs: _knobs, size: _size, link: _link, replaces: _replaces, builtInApp: _built, ...kept } = now;
  const from = version.kept?.approvedFrom;
  const { approvedFrom: _from, ...rest } = kept;
  S.saveSpec(kind, name, { ...rest, ...(rest.builtAgainst ? { builtAgainst: S.withoutBefore(rest.builtAgainst) } : {}), ...(old.knobs ? { knobs: old.knobs } : {}), ...(old.size ? { size: old.size } : {}), ...(old.link ? { link: old.link } : {}), ...(old.replaces ? { replaces: old.replaces } : {}), ...(from ? { approvedFrom: from } : {}), ...(version.kept?.builtInApp ? { builtInApp: version.kept.builtInApp } : {}) });
  const written = current(kind, name);
  const title = version.title ? ` (${version.title})` : '';
  const entry = add(kind, name, index, written, { label: `Restored the look of version ${version.n}${title}`, source: { type: 'restore', version: version.id, part: 'look', ...(version.source?.run ? { run: version.source.run, variant: version.source.variant } : {}) }, note: `${version.label}. The examples and states are the ones from before the restore.` });
  writeIndex(kind, name, index);
  S.logDecision({ action: 'version-restored', kind, name, version: version.n, as: entry.n, part: 'look', ...(version.title ? { title: version.title } : {}) });
  return { ok: true, id: entry.id, n: entry.n, from: version.n, part: 'look' };
}

export function pickDir(pick, kind, name) {
  if (pick?.runId !== VERSION_PICK) return S.variantDir(pick.runId, pick.variant);
  return materialize(S.checkKind(kind), name, known(kind, name, pick.variant).version);
}
