import path from 'node:path';
import * as S from '../store.js';
import { getSelection } from './agentState.js';
import { isItemKind } from '../kinds.js';
import { tunedKnobs } from '../rounds/knobCarry.js';
import * as V from '../versions.js';
import { knobWords } from '../rounds/knobs.js';

export function picksWithContext(picks) {
  return picks.map((p) => {
    let of = null;
    try {
      if (p.runId !== 'version') {
        const r = S.getRun(p.runId);
        of = { kind: r.kind, name: r.name, plan: r.plan?.find((x) => x.id === p.variant)?.name || undefined };
      }
    } catch {
    }
    return { ...p, ...(of || {}) };
  });
}

export const tunedFor = (runId, variant) => getSelection().tuned.find((t) => t.runId === runId && t.variant === variant) || null;

export const withTuning = (pick) => {
  if (pick.knobs) return pick;
  const t = tunedFor(pick.runId, pick.variant);
  return t ? { ...pick, knobs: t.knobs } : pick;
};

export function withNote(pick) {
  if (pick.note.trim() || pick.runId === 'version') return pick;
  try {
    return { ...pick, note: S.getRun(pick.runId).yourNotes?.[pick.variant] ?? '' };
  } catch {
    return pick;
  }
}

function tunedSpecOf(t) {
  if (t.runId === 'version') {
    const open = getSelection().open;
    if (!open?.kind || !open?.name) return null;
    let spec = null;
    try {
      spec = JSON.parse(V.versionFiles(open.kind, open.name, t.variant)['spec.json'] ?? 'null');
    } catch {
    }
    return { kind: open.kind, name: open.name, spec: spec || S.getArtifact(open.kind, open.name).spec };
  }
  const run = S.getRun(t.runId);
  if (!isItemKind(run.kind)) return null;
  let item = null;
  try {
    item = S.getArtifact(run.kind, run.name).spec;
  } catch {
  }
  const approved = item?.approvedFrom?.run === t.runId && item.approvedFrom.variant === t.variant;
  return { kind: run.kind, name: run.name, spec: approved ? item : S.readJson(path.join(S.variantDir(t.runId, t.variant), 'spec.json'), null) };
}

export function tunedWithContext(list) {
  const out = [];
  for (const t of list || []) {
    let of = null;
    try {
      of = tunedSpecOf(t);
    } catch {
    }
    if (!of) continue;
    const words = tunedKnobs(t, of.spec).map((k) => `${k.label} (--knob-${k.id}): ${knobWords(k.knob, k.to)}${k.from !== undefined ? `, from its default of ${knobWords(k.knob, k.from)}` : ''}`);
    if (words.length) out.push({ runId: t.runId, variant: t.variant, kind: of.kind, name: of.name, words });
  }
  return out;
}
