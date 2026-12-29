import { TMP } from '../setup.js';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createCompiler } from '../../server/compile/compiler.js';

export const HOME = path.join(TMP, 'apart');
export const APP = path.join(HOME, 'project');
export const ROOT = path.join(APP, '.flipbook');
export const RAN = path.join(HOME, 'ran');
export const put = (rel, text) => {
  const file = path.join(HOME, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
};
export const leavesMark = `require('node:fs').writeFileSync(${JSON.stringify(RAN)}, 'x');\n`;
let n = 0;
export const nextRound = () => `r${n + 1}`;
export const TRIED = (id) => `versions/.view/tried/${id}/a/pages/X`;
export async function design(files, place = (id) => `runs/${id}/a`) {
  const dir = place(`r${++n}`);
  for (const [name, text] of Object.entries(files)) put(`project/.flipbook/${dir}/${name}`, text);
  const compiler = createCompiler({ root: ROOT, app: APP, base: '/ws' });
  try {
    const out = await compiler.compile(`${dir}/X.tsx`);
    const code = out.url ? (await compiler.serve(out.url)).body : '';
    const css = (await Promise.all((out.styles ?? []).map((s) => compiler.serve(s.url)))).map((s) => s.body).join('\n');
    return { ...out, code, css, said: JSON.stringify(out.problems) };
  } finally {
    compiler.close();
  }
}

export const shortOf = (dir) => execFileSync('cmd.exe', ['/d', '/c', `for %I in ("${dir}") do @echo %~sI`], { encoding: 'utf8', windowsVerbatimArguments: true }).trim();

export function makeApp() {
  put('project/package.json', '{ "name": "project" }');
  put('project/postcss.config.cjs', "module.exports = { plugins: [{ postcssPlugin: 'marks', Declaration(d) { if (d.value === 'app-color') d.value = 'teal'; } }] };\n");
  put('project/src/theme.css', '.theme { color: app-color; }\n');
  put('private/hidden-name.txt', 'private text');
  put('private/hidden.css', '.hidden { color: red; }\n');
}
