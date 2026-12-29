import { getWorkspace } from '../api';
import { compiledAddress, DesignProblem, readCompiled, type Compiled, type CompiledStyle } from './compiledDesign';
import { factoryOf, runInFrame } from './frameDesign';
import { readProblem, type CompileProblem } from './loadProblem';
import { packedModules, packedNow } from './packed';
import { boundedOnce, slashId } from './previewStyles';
import { shareModules } from '../sharedModules';
import { filesUrl } from '../viewScreens';

const sources = boundedOnce<{ spec: any; shell: unknown }>(400);

export const demoUrl = (base: string, dir: string, name: string) => `${base}/${dir}/${name}.demo.tsx`;

export async function loadSource(dir: string, name: string, version: string) {
  const packed = packedNow();
  if (packed) return { ...(packed.sources[dir] as { spec: any; shell: { name: string; props: Record<string, unknown> } | null }), workspace: null, url: demoUrl('', dir, name), base: '' };
  const from = `${filesUrl(dir, name)}&only=spec`;
  const [{ spec, shell }, workspace] = await Promise.all([
    sources.once(`${from}@${version}`, () => fetch(from).then((r) => r.json()).then(({ spec, shell }) => ({ spec, shell }))),
    getWorkspace(),
  ]);
  const base: string = workspace?.current?.base || '/workspace';
  return { spec, workspace, url: demoUrl(base, dir, name), shell: (shell as { name: string; props: Record<string, unknown> } | null) || null, base };
}

export async function causeOf(url: string): Promise<CompileProblem | null> {
  try {
    const res = await fetch(`/api/load-problem?url=${encodeURIComponent(url)}`, { cache: 'no-store', signal: AbortSignal.timeout(3_000) });
    return res.ok ? readProblem(await res.json()) : null;
  } catch {
    return null;
  }
}

const answers = new Map<string, Promise<Compiled>>();
export const forgetCompiled = () => answers.clear();
function compiledOf(entry: string): Promise<Compiled> {
  let answer = answers.get(entry);
  if (!answer) {
    answer = fetch(compiledAddress(entry), { cache: 'no-store' }).then(async (res) => {
      if (res.status >= 500) throw new Error(`Failed to fetch dynamically imported module: ${entry}`);
      return readCompiled(await res.json().catch(() => null));
    });
    const asked = answer;
    asked.catch(() => answers.get(entry) === asked && answers.delete(entry));
    if (answers.size > 400) answers.clear();
    answers.set(entry, asked);
  }
  return answer;
}

const signOf = (c: Compiled) => c.url || `!${c.problems.map((p) => p.message).join('\n')}`;
export const signsOf = (entries: string[]) => packedNow() ? Promise.resolve(entries) : Promise.all(entries.map((e) => compiledOf(e).then(signOf, () => '')));

export type LoadedStyle = { id: string; text: string };
const cssTexts = new Map<string, Promise<string | null>>();

function fetchCss(url: string): Promise<string | null> {
  const hit = cssTexts.get(url);
  if (hit) return hit;
  const p = fetch(url).then((r) => (r.ok ? r.text() : null), () => null);
  if (cssTexts.size > 400) cssTexts.clear();
  cssTexts.set(url, p);
  p.then((text) => {
    if (text === null && cssTexts.get(url) === p) cssTexts.delete(url);
  });
  return p;
}

async function loadStyles(styles: CompiledStyle[]): Promise<LoadedStyle[]> {
  const texts = await Promise.all(styles.map((s) => fetchCss(s.url)));
  const out: LoadedStyle[] = [];
  styles.forEach((s, i) => {
    if (texts[i] !== null) out.push({ id: slashId(s.id), text: texts[i]! });
  });
  return out;
}

export function mergeStyles(first: LoadedStyle[], second: LoadedStyle[]): LoadedStyle[] {
  if (!second.length) return first;
  const seen = new Set(first.map((s) => s.id));
  return [...first, ...second.filter((s) => !seen.has(s.id))];
}

const factories = boundedOnce<ReturnType<typeof factoryOf>>(40);
const factoryAt = (url: string) =>
  factories.once(url, async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch dynamically imported module: ${url}`);
    return factoryOf(await res.text(), new URL(url, window.location.href).href);
  });
const sharedNow = () => (window as unknown as { __flipbookShared: Record<string, unknown> }).__flipbookShared;

let packedLoad: ReturnType<typeof packedModules> | null = null;
async function importPacked(entry: string, win?: Window) {
  const packed = packedNow()!;
  const made = packed.entries[entry];
  if (!made) throw new Error(`"${entry}" is not in this file.`);
  await shareModules();
  if (made.framed) return { mod: win ? runInFrame(factoryOf(packed.modules[made.url], made.url), win as unknown as Record<string, unknown>, sharedNow()) : {}, url: made.url, styles: made.styles, whole: true };
  packedLoad ??= packedModules(packed.modules, sharedNow());
  return { mod: packedLoad(made.url) as any, url: made.url, styles: made.styles, whole: true };
}

export async function importDesign(entry: string, win?: Window): Promise<{ mod: any; url: string; styles: LoadedStyle[]; whole: boolean }> {
  if (packedNow()) return importPacked(entry, win);
  const [compiled] = await Promise.all([compiledOf(entry), shareModules()]);
  if (!compiled.url) throw new DesignProblem(compiled.problems[0]);
  const [loaded, styles] = await Promise.all([compiled.framed ? factoryAt(compiled.url) : import(/* @vite-ignore */ compiled.url), loadStyles(compiled.styles)]);
  const mod = !compiled.framed ? loaded : win ? runInFrame(loaded, win as unknown as Record<string, unknown>, sharedNow()) : {};
  return { mod, url: compiled.url, styles, whole: styles.length === compiled.styles.length };
}
