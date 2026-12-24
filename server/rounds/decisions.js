export const MAX_DECISIONS = 6;
export const NAME_MAX = 40;
export const QUESTION_MAX = 200;
export const FIDELITIES = ['design', 'layout'];
export const OPTION_LETTERS = 'abcd';
export const PART_RE = /^[a-z][a-z0-9-]{0,39}$/;

const MIN_OPTIONS = 2;
const MAX_OPTIONS = 4;

export const letterOf = (id) => String(id || '').slice(-1).toLowerCase();
export const codeOf = (id) => String(id || '').toUpperCase();
export const isDecisionRound = (run) => Array.isArray(run?.decisions) && run.decisions.length > 0;
export const decisionOf = (run, variantId) => (isDecisionRound(run) ? run.decisions.find((d) => Array.isArray(d?.options) && d.options.includes(String(variantId || '').toLowerCase())) || null : null);
export const optionIds = (decisions) => (Array.isArray(decisions) ? decisions.flatMap((d) => (Array.isArray(d?.options) ? d.options : [])) : []);

export function cleanDecisions(input) {
  if (!Array.isArray(input)) return { error: 'decisions is a list of 1 to 6 decisions, each { name, part, question, fidelity, options }.' };
  if (input.length < 1 || input.length > MAX_DECISIONS) return { error: `A round asks 1 to ${MAX_DECISIONS} decisions; this gave ${input.length}.` };
  const out = [];
  for (const [i, d] of input.entries()) {
    const n = i + 1;
    if (!d || typeof d !== 'object' || Array.isArray(d)) return { error: `Decision ${n} is not an object: give { name, part, question, fidelity, options }.` };
    const name = typeof d.name === 'string' ? d.name.trim() : '';
    if (!name) return { error: `Decision ${n} needs a name: what it decides, in a few words.` };
    if (name.length > NAME_MAX) return { error: `Decision ${n}'s name is ${name.length} characters; keep it to ${NAME_MAX}.` };
    let part;
    if (d.part !== undefined && d.part !== null && d.part !== '') {
      part = typeof d.part === 'string' ? d.part.trim() : '';
      if (!PART_RE.test(part)) return { error: `Decision ${n}'s part "${String(d.part)}" is not a data-part value: lowercase letters, digits and dashes, starting with a letter, at most 40 characters (such as "header"). Leave it out for the whole design.` };
    }
    let question;
    if (d.question !== undefined && d.question !== null && d.question !== '') {
      question = typeof d.question === 'string' ? d.question.trim() : '';
      if (question.length > QUESTION_MAX) return { error: `Decision ${n}'s question is ${question.length} characters; keep it to ${QUESTION_MAX}.` };
    }
    const fidelity = d.fidelity === undefined || d.fidelity === null || d.fidelity === '' ? 'design' : d.fidelity;
    if (!FIDELITIES.includes(fidelity)) return { error: `Decision ${n}'s fidelity is "design" or "layout".` };
    const count = d.options === undefined || d.options === null ? MIN_OPTIONS : d.options;
    if (!Number.isInteger(count) || count < MIN_OPTIONS || count > MAX_OPTIONS) return { error: `Decision ${n}'s options is how many options it offers: a whole number from ${MIN_OPTIONS} to ${MAX_OPTIONS}.` };
    out.push({
      n,
      name,
      ...(part ? { part } : {}),
      ...(question ? { question } : {}),
      fidelity,
      options: Array.from({ length: count }, (_, k) => `${n}${OPTION_LETTERS[k]}`),
    });
  }
  return { decisions: out };
}

export function approveRefusal(run, variantId) {
  if (!isDecisionRound(run)) return null;
  const id = String(variantId || '').toLowerCase();
  const d = decisionOf(run, id);
  if (d?.fidelity === 'layout') return `${codeOf(id)} is a layout: a gray wireframe. Start a design round with it as a pick to design it in full.`;
  if (run.decisions.length >= 2) return `Round ${run.id} asks several decisions. Combine the person's picks in a new round: flipbook_start_round with picks, one per chosen option, each note saying which part to take.`;
  return null;
}

export function cleanChosen(run) {
  const out = {};
  if (!isDecisionRound(run) || !run.chosen || typeof run.chosen !== 'object') return out;
  for (const d of run.decisions) {
    const id = run.chosen[String(d.n)];
    if (typeof id === 'string' && d.options.includes(id)) out[String(d.n)] = id;
  }
  return out;
}

export function choiceProblem(run, decision, variant) {
  if (!isDecisionRound(run)) return { status: 400, error: `Round ${run.id} asks no decisions, so it has nothing to choose.` };
  if (run.approved) return { status: 409, error: `Round ${run.id} is decided: a variant of it was approved.` };
  const n = Number(decision);
  const d = Number.isInteger(n) ? run.decisions.find((x) => x.n === n) : null;
  if (!d) return { status: 400, error: `Round ${run.id} has no decision ${String(decision)}. It has ${run.decisions.map((x) => x.n).join(', ')}.` };
  const id = String(variant ?? '').toLowerCase();
  if (!id) return null;
  if (!d.options.includes(id)) return { status: 400, error: `${codeOf(id) || 'That'} is not an option of decision ${d.n}. Its options are ${d.options.map(codeOf).join(', ')}.` };
  const v = (run.variants || []).find((x) => x.id === id);
  if (!v || v.status !== 'ready') return { status: 409, error: `${codeOf(id)} is not ready to choose yet.` };
  return null;
}

export function withChoice(run, decision, variant) {
  const chosen = cleanChosen(run);
  const key = String(Number(decision));
  const id = String(variant ?? '').toLowerCase();
  if (id) chosen[key] = id;
  else delete chosen[key];
  return chosen;
}

export function decisionsSummary(run) {
  if (!isDecisionRound(run)) return {};
  const chosen = cleanChosen(run);
  return {
    decisions: run.decisions.map((d) => ({ n: d.n, name: d.name, ...(d.part ? { part: d.part } : {}), ...(d.question ? { question: d.question } : {}), fidelity: d.fidelity, options: d.options.map(codeOf) })),
    chosen: run.decisions.filter((d) => chosen[String(d.n)]).map((d) => codeOf(chosen[String(d.n)])),
    open: run.decisions.filter((d) => !chosen[String(d.n)]).map((d) => d.n),
  };
}
