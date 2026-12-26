import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { appSetup } from './files.js';
import { packageRoot } from './styles.js';
import { nodeModulesDirs } from '../packagePaths.js';
import { jsonIn } from '../paths.js';

const SETUP = /must be (?:used|wrapped|rendered|called) (?:with)?in|within an? |inside an? |Provider|<Router>|data router|No QueryClient|\bas it is null\b|useContext|Target container|error #299/i;
const NO_MESSAGE = /^(?:Error|Invariant failed\.?|Invariant Violation)$/i;
const ON_THE_SERVER = /error #482\b|async\/await is not yet supported in Client Components|is an async Client Component/i;
const NEVER_DREW = /nothing was drawn within/;
const NO_VALUE = /^Cannot read properties of undefined \(reading '([\w$]+)'\)|\btheme\.(?:[\w$]+\.)*([\w$]+) is not a function/;
const NO_NAME = /^(?:ReferenceError: )?([\w$]+) is not defined\b/;
const FROM_BUNDLER = /^(?:__\w+__|[A-Z][A-Z\d_]+|process)$/;
const BAD_DATE = /^(?:RangeError: )?Invalid time value\b/;
const CANNOT_LOAD = /can't be drawn: .*(?:\bimports "|\bimports the package\b|\bimported by\b|is not exported by)/;
const PREFIX = /^\S+ can't be drawn: (?:its code does not compile: )?/;
const STYLES_FAILED = /styles in .* did not compile/;
const NO_PACKAGE = /(?:imports the package "|The package "|Cannot find (?:module|package) ')((?:@[\w.-]+\/)?[\w.-]*)([^"']*["'])?/;
const THEMED = /from\s*['"](?:@emotion\/(?:react|styled)|styled-components|@mui\/[^'"]+|@linaria\/[^'"]+)['"]/;
const NEXT_PART = /from\s*['"](next\/(?:navigation|router|font\/google|font\/local|headers))['"]/g;
const NEXT_SAYS = /\bof null\b|\buse(?:Params|SearchParams|Pathname|Router|SelectedLayoutSegments?)\b.* as it is null|app router|NextRouter|is not exported by/i;

function readsTheme(code, key) {
  if (!THEMED.test(code) || !/\btheme\b/.test(code)) return false;
  const asked = key.replace(/\$/g, '\\$');
  if ([...code.matchAll(new RegExp(String.raw`(?<![\w$.])[\w$]+(?:\??\.[\w$]+)*?\??\.${asked}\b`, 'g'))].some((m) => !/\btheme\b/.test(m[0]))) return false;
  return new RegExp(String.raw`\btheme\b(?:\??\.[\w$]+|\([^()]*\))*\??\.${asked}\b`).test(code);
}

const cutShort = (text) => (text.endsWith('…') ? text.slice(0, -1).trimEnd() : null);
export const sameCause = (a, b) => a === b || [[a, b], [b, a]].some(([x, y]) => cutShort(x) && y.startsWith(cutShort(x)));

const isAsync = (code, name) => Boolean(name) && new RegExp(name === 'default' ? String.raw`\bexport\s+default\s+async\b` : String.raw`\basync\s+function\s+${name}\b|\b${name}\s*(?::[^=\n]+)?=\s*async\b`).test(code);

function neverInstalled(said, file) {
  const [, name, closed] = said.match(NO_PACKAGE) ?? [];
  if (!name || !file) return null;
  const { dependencies, devDependencies } = jsonIn(path.join(packageRoot(file, S.repoRoot()), 'package.json'));
  const meant = Object.keys({ ...dependencies, ...devDependencies }).filter((n) => n === name || (!closed && n.startsWith(name)));
  return meant.length > 0 && !meant.some((n) => nodeModulesDirs(path.dirname(file)).some((dir) => fs.existsSync(path.join(dir, n))));
}

export function causeOf(said, short, link) {
  const file = link && S.repoRoot() ? path.join(S.repoRoot(), link.file) : null;
  const code = file && /\.[cm]?[jt]sx?$/i.test(file) ? (S.readText(file) ?? '') : '';
  if (ON_THE_SERVER.test(said) || (NEVER_DREW.test(said) && isAsync(code, link?.export ?? ''))) return { cause: 'It runs on the server (an async component), so it cannot be drawn here', setup: false, fix: 'server' };
  const plain = short.replace(PREFIX, '');
  const missing = said.match(NO_VALUE);
  if (missing && readsTheme(code, missing[1] ?? missing[2])) return { cause: 'The theme that its styles read is missing', setup: true, fix: 'theme' };
  const value = missing?.[1] && code.match(new RegExp(String.raw`\b((?:process|import\.meta)\.env\.[\w$]+)!?\.${missing[1].replace(/\$/g, '\\$')}\b`));
  if (value) return { cause: `${value[1]} has no value here`, setup: true, fix: 'define' };
  const standIns = appSetup(S.getRoot()).standIns ?? {};
  const next = NEXT_SAYS.test(said) ? [...new Set([...code.matchAll(NEXT_PART)].map((m) => m[1]))].filter((name) => !standIns[name]) : [];
  if (next.length) return { cause: `${next.join(' and ')} only ${next.length > 1 ? 'work' : 'works'} in the running Next.js app`, setup: true, fix: 'next' };
  if (neverInstalled(said, file)) return { cause: "The app's own packages are not installed", setup: true, fix: 'install' };
  if (CANNOT_LOAD.test(said)) return { cause: plain, setup: STYLES_FAILED.test(plain), fix: 'load' };
  const name = said.match(NO_NAME)?.[1];
  if (name) return { cause: short, setup: true, fix: FROM_BUNDLER.test(name) ? 'define' : 'global' };
  if (BAD_DATE.test(said)) return { cause: short, setup: false, fix: 'date' };
  if (NO_MESSAGE.test(short)) return { cause: `${short} (its library says no more than that)`, setup: true };
  return { cause: plain, setup: SETUP.test(said) || STYLES_FAILED.test(plain) };
}
