import crypto from 'node:crypto';
import { HttpError } from '../store.js';
import { onWorkspaceChange } from '../workspace.js';

export const LOG_MAX = 300;
export const RESULT_MAX = 200 * 1024;
export const ARGS_MAX = 200 * 1024;
export const BODIES_KEPT = 40;
export const BODIES_MAX = 4 * 1024 * 1024;
export const SMALL_BODY = 4 * 1024;
export const DROPPED_NOTE = `Flipbook no longer keeps what was sent and answered in this call: it keeps them for the ${BODIES_KEPT} most recent calls, and for an older one only when they are short.`;
const SUMMARY_MAX = 120;

let calls = [];
let events = () => null;

export function setCallEvents(get) {
  events = typeof get === 'function' ? get : () => null;
}

const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 3).trimEnd()}...` : text);
const oneLine = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const listOf = (v) => (Array.isArray(v) ? v.map(oneLine).filter(Boolean) : typeof v === 'string' ? v.split(',').map(oneLine).filter(Boolean) : []);

const DIRECTIONS = ['flavors', 'libraries', 'references', 'patterns'];

export function summarize(tool, args) {
  const a = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
  const bits = tool === 'flipbook_systems' ? [oneLine(a.action), oneLine(a.id)].filter(Boolean) : [];
  const item = [a.kind && a.name ? `${oneLine(a.kind)} ${oneLine(a.name)}` : oneLine(a.name)].filter(Boolean);
  bits.push(...item);
  if (a.runId) bits.push(`round ${oneLine(a.runId)}${a.variant ? `, variant ${oneLine(a.variant).toUpperCase()}` : ''}`);
  else if (a.variant) bits.push(`variant ${oneLine(a.variant).toUpperCase()}`);
  if (a.what) bits.push(oneLine(a.what));
  if (a.topic) bits.push(`topic ${oneLine(a.topic)}`);
  if (a.flow) bits.push(`flow ${oneLine(a.flow)}`);
  if (a.screen) bits.push(`screen ${oneLine(a.screen)}`);
  if (Number(a.count) > 0) bits.push(`${Number(a.count)} variant${Number(a.count) === 1 ? '' : 's'}`);
  for (const key of DIRECTIONS) {
    const list = listOf(a[key]);
    if (list.length) bits.push(`${key}: ${list.join(', ')}`);
  }
  if (Array.isArray(a.ids) && a.ids.length) bits.push(`ids: ${listOf(a.ids).join(', ')}`);
  if (Array.isArray(a.include)) bits.push(`include: ${listOf(a.include).join(', ')}`);
  if (Array.isArray(a.rules)) bits.push(`${a.rules.length} rule${a.rules.length === 1 ? '' : 's'}`);
  if (a.patch && typeof a.patch === 'object') bits.push('token patch');
  if (a.tokens && typeof a.tokens === 'object') bits.push('whole tokens file');
  if (typeof a.product === 'string') bits.push(`product text, ${a.product.length} chars`);
  if (typeof a.designBrief === 'string') bits.push(`design brief, ${a.designBrief.length} chars`);
  if (typeof a.notes === 'string' && a.notes.trim()) bits.push(`notes, ${a.notes.length} chars`);
  if (a.plan) bits.push('with plan');
  if (a.usePicks) bits.push('uses picks');
  if (Array.isArray(a.picks) && a.picks.length) bits.push(`${a.picks.length} pick${a.picks.length === 1 ? '' : 's'}`);
  if (a.fromCurrent) bits.push('from current');
  if (typeof a.brief === 'string' && a.brief.trim()) bits.push(`"${oneLine(a.brief)}"`);
  return clip(bits.join(', ') || (Object.keys(a).length ? Object.keys(a).join(', ') : 'no arguments'), SUMMARY_MAX);
}

const firstText = (result) => (Array.isArray(result?.content) ? result.content.find((c) => c && c.type === 'text') : null);

export function runIdOf(args, result) {
  if (args && typeof args === 'object' && typeof args.runId === 'string' && args.runId.trim()) return args.runId.trim();
  const first = firstText(result);
  if (!first) return '';
  try {
    const parsed = JSON.parse(String(first.text ?? ''));
    return parsed && typeof parsed === 'object' && typeof parsed.runId === 'string' ? parsed.runId : '';
  } catch {
    return '';
  }
}

function storedArgs(args) {
  const value = args ?? {};
  let text;
  try {
    text = JSON.stringify(value);
  } catch {
    const note = '(The arguments could not be stored.)';
    return { value: note, chars: note.length };
  }
  if (typeof text !== 'string') return { value, chars: 0 };
  if (text.length <= ARGS_MAX) return { value, chars: text.length };
  const clipped = `${text.slice(0, ARGS_MAX)}... (Clipped: the arguments were ${text.length} characters, so only the first ${ARGS_MAX} are kept.)`;
  return { value: clipped, chars: clipped.length };
}

const bodies = new WeakMap();

function dropOldBodies() {
  let kept = 0;
  let size = 0;
  for (let i = calls.length - 1; i >= 0; i -= 1) {
    const call = calls[i];
    const chars = bodies.get(call);
    if (chars === undefined || chars <= SMALL_BODY) continue;
    if (kept < BODIES_KEPT && (kept === 0 || size + chars <= BODIES_MAX)) {
      kept += 1;
      size += chars;
      continue;
    }
    calls[i] = { ...call, args: DROPPED_NOTE, result: '', dropped: true };
  }
}

const textOf = (result) => (Array.isArray(result?.content) ? result.content.filter((c) => c && c.type === 'text').map((c) => String(c.text ?? '')).join('\n') : '');

export function recordCall({ tool, args, result, error, ms, at = new Date() }) {
  const text = error ? '' : textOf(result);
  const failed = Boolean(error) || Boolean(result?.isError);
  const runId = runIdOf(args, error ? null : result);
  const message = error ? oneLine(error?.message || error) : failed ? text : '';
  const stored = storedArgs(args);
  const body = text.length > RESULT_MAX ? text.slice(0, RESULT_MAX) : text;
  const call = {
    id: crypto.randomBytes(5).toString('hex'),
    at: (at instanceof Date ? at : new Date(at)).toISOString(),
    tool: String(tool || ''),
    summary: summarize(tool, args),
    ms: Math.max(0, Math.round(Number(ms) || 0)),
    ok: !failed,
    ...(failed ? { error: clip(message || 'The call failed.', 2000) } : {}),
    resultChars: text.length,
    ...(runId ? { runId } : {}),
    args: stored.value,
    result: body,
  };
  bodies.set(call, stored.chars + body.length);
  calls.push(call);
  if (calls.length > LOG_MAX) calls = calls.slice(calls.length - LOG_MAX);
  dropOldBodies();
  events()?.broadcast?.({ agentCall: { id: call.id } });
  return call;
}

export async function loggedCall(tool, args, run) {
  const started = Date.now();
  let result;
  try {
    result = await run();
  } catch (e) {
    try {
      recordCall({ tool, args, error: e, ms: Date.now() - started });
    } catch {
    }
    throw e;
  }
  try {
    recordCall({ tool, args, result, ms: Date.now() - started });
  } catch {
  }
  return result;
}

export function activityList() {
  return { calls: calls.slice().reverse().map(({ args, result, dropped, ...rest }) => rest), max: LOG_MAX };
}

export function activityCall(id) {
  const call = calls.find((c) => c.id === String(id || ''));
  if (!call) throw new HttpError(404, 'That call is no longer in the log.');
  return { ...call };
}

export function clearCalls() {
  calls = [];
}

onWorkspaceChange(() => clearCalls());
