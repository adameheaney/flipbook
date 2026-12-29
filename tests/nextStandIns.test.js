import { TMP } from './setup.js';
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as flowParts from '../src/designFlow.ts';
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import * as ReactDOM from 'react-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import * as S from '../server/store.js';
import { openWorkspace } from '../server/workspace.js';
import { callTool } from '../server/mcp/tools.js';
import { createCompiler } from '../server/compile/compiler.js';
import { designCss } from '../server/compile/css.js';
import { appGuide } from '../server/app/guide.js';
import { nextInUse } from '../server/app/next.js';
import { clearScanCache, scanRepo } from '../server/scan/scan.js';
import { addToLibrary } from '../server/app/library.js';
import { factoryOf, runInFrame } from '../src/preview/frameDesign.ts';

const APP = path.join(TMP, 'next-app');
const ROOT = path.join(APP, '.flipbook');
const put = (rel, text) => {
  const file = path.join(APP, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const gone = (rel) => fs.rmSync(path.join(APP, ...rel.split('/')), { recursive: true, force: true });
const shared = { react: React, 'react/jsx-runtime': jsxRuntime, 'react-dom': ReactDOM, '@flow': flowParts };

async function drawn(part, { props = '', around = ['', ''] } = {}) {
  put('.flipbook/app/preview.tsx', 'export const Preview = ({ children }) => children;\n');
  put('.flipbook/pages/Home/Home.demo.tsx', `import { ${part} } from '@app/src/parts';\n${around[0] ? "import { NextPath } from 'next/navigation';\n" : ''}export default () => ${around[0] || '<>'}<${part} ${props} />${around[1] || '</>'};\n`);
  const compiler = createCompiler({ root: ROOT, app: APP, base: '/ws' });
  try {
    const out = await compiler.compile('pages/Home/Home.demo.tsx');
    if (!out.url) return { ...out, html: '', css: '' };
    const code = (await compiler.serve(out.url)).body;
    const css = (await Promise.all(out.styles.map((s) => compiler.serve(s.url)))).map((s) => s.body).join('\n');
    const Page = runInFrame(factoryOf(code, 'demo'), { URL, URLSearchParams, Error }, shared).default;
    return { ...out, code, css, element: React.createElement(Page), html: renderToStaticMarkup(React.createElement(Page)) };
  } finally {
    compiler.close();
  }
}

const NEXT = { version: '16.5.3' };
before(() => {
  put('package.json', '{ "name": "shop", "dependencies": { "next": "16", "react": "19" } }');
  put('node_modules/next/package.json', JSON.stringify({ name: 'next', ...NEXT }));
  for (const name of ['link', 'image', 'navigation', 'font/google', 'font/local']) put(`node_modules/next/${name}.js`, 'throw new Error("the real Next.js ran");\n');
  put('node_modules/uses-next/package.json', '{ "name": "uses-next", "version": "1.0.0", "main": "index.js", "type": "module" }');
  put('node_modules/uses-next/index.js', "import { usePathname } from 'next/navigation.js';\nexport const useHere = () => usePathname();\n");
  put('tsconfig.json', '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } }, "include": ["src"] }');
  put('.flipbook/tokens.ts', 'export const motionTokens = {};\n');
  put('src/own.woff2', 'a font file');
  put('src/fonts.ts', "import { Instrument_Sans, JetBrains_Mono as Mono } from 'next/font/google';\nimport localFont from 'next/font/local';\nexport const sans = Instrument_Sans({ subsets: ['latin'], variable: '--font-sans' });\nexport const mono = Mono({ subsets: ['latin'], weight: '500' });\nexport const own = localFont({ src: './own.woff2', variable: '--font-own', weight: '100 900' });\n");
  put('src/parts.tsx', `import Image, { getImageProps } from 'next/image';
import Link, { useLinkStatus } from 'next/link';
import { redirect, usePathname, useParams, useRouter, useSearchParams, useSelectedLayoutSegment } from 'next/navigation';
import { useHere } from 'uses-next';
import { mono, own, sans } from './fonts';
export const Links = () => <><Link href="/orders" prefetch={false} className="nav">Orders</Link><Link href={{ pathname: '/find', query: { q: 'red shoes', tag: ['a', 'b'] }, hash: 'top' }}>Find</Link><Link href="/old" legacyBehavior><a className="old">Old</a></Link></>;
export const Pictures = () => <><Image src="/a.png" alt="A" width={120} height="80" priority quality={90} placeholder="blur" blurDataURL="x" className="pic" /><div><Image src="/b.png" alt="" fill sizes="50vw" style={{ objectFit: 'cover' }} /></div><Image src={{ src: '/c.png', width: 400, height: 200 }} alt="C" width={100} /></>;
export const Props = () => <img {...getImageProps({ src: '/d.png', alt: 'D', width: 10, height: 20 }).props} />;
export const Where = () => { const r = useRouter(); r.push('/x'); return <p data-pending={useLinkStatus().pending}>{[usePathname(), useSearchParams().get('tab'), useParams().id, useSelectedLayoutSegment(), useHere()].join(' ')}</p>; };
export const Stable = () => <p>{useSearchParams().toString()}</p>;
export const Away = () => redirect('/login');
export const Fonts = () => <div className={sans.variable + ' ' + own.variable}><p className={sans.className}>A</p><p className={mono.className} style={mono.style}>B</p><p className={own.className}>C</p></div>;
`);
});

test('a link keeps its address and class, and is a plain a', async () => {
  const { html, problems } = await drawn('Links');
  assert.deepEqual(problems, []);
  assert.equal(html, '<a class="nav" href="/orders">Orders</a><a href="/find?q=red+shoes&amp;tag=a&amp;tag=b#top">Find</a><a class="old" href="/old">Old</a>');
});

test('a click on a link runs the app\'s own code and goes nowhere', async () => {
  const { element } = await drawn('Links');
  const find = (node) => {
    if (typeof node?.type === 'function') return find(node.type(node.props));
    if (node?.props?.onClick) return node;
    for (const child of [node?.props?.children ?? []].flat()) {
      const hit = find(child);
      if (hit) return hit;
    }
    return null;
  };
  let stopped = 0;
  find(element).props.onClick({ preventDefault: () => (stopped += 1) });
  assert.equal(stopped, 1);
});

test('an image keeps width, height, fill, object-fit and the size of a static import', async () => {
  const { html } = await drawn('Pictures');
  assert.match(html, /<img class="pic" alt="A" width="120" height="80" src="\/a\.png"\/>/);
  assert.match(html, /<img sizes="50vw" alt="" src="\/b\.png" style="position:absolute;height:100%;width:100%;left:0;top:0;right:0;bottom:0;object-fit:cover"\/>/);
  assert.match(html, /<img alt="C" width="100" height="50" src="\/c\.png"\/>/);
  assert.match((await drawn('Props')).html, /<img alt="D" width="10" height="20" src="\/d\.png"\/>$/);
});

test('the path comes from NextPath, also in a package that asks Next.js for it', async () => {
  assert.equal((await drawn('Where')).html, '<p data-pending="false">/    /</p>');
  const { html } = await drawn('Where', { around: ['<NextPath path="/orders/42?tab=open#x" params={{ id: "42" }}>', '</NextPath>'] });
  assert.equal(html, '<p data-pending="false">/orders/42 open 42 orders /orders/42</p>');
});

test('a part that redirects says so', async () => {
  await assert.rejects(drawn('Away'), /it sends the person to \/login/);
});

test('a font gives its class and variable, a local file is drawn and nothing comes from the web', async () => {
  const { html, css, problems } = await drawn('Fonts');
  assert.deepEqual(problems, []);
  const [, sansVar, ownVar, sans, mono, own] = html.match(/class="(\S+) (\S+)"><p class="(\S+)">A<\/p><p class="(\S+)" style="[^"]*">B<\/p><p class="(\S+)">/);
  assert.match(css, new RegExp(`\\.${sansVar} \\{ --font-sans: 'Instrument Sans', sans-serif; \\}`));
  assert.match(css, new RegExp(`\\.${sans} \\{ font-family: 'Instrument Sans', sans-serif; font-style: normal; \\}`));
  assert.match(css, new RegExp(`\\.${mono} \\{ font-family: 'JetBrains Mono', monospace; font-weight: 500; font-style: normal; \\}`));
  assert.match(css, new RegExp(`\\.${ownVar} \\{ --font-own: '${own}', sans-serif; \\}`));
  assert.match(css, /@font-face \{[^}]*src: url\("?data:font\/woff2;base64,/);
  assert.match(css, /font-weight: 100 900/);
  assert.doesNotMatch(css, /https?:/);
});

test('a stand-in or a file of the app\'s own always wins', async () => {
  put('.flipbook/app/config.json', '{ "standIns": { "next/link": "stand-ins/link.tsx" } }');
  put('.flipbook/app/stand-ins/link.tsx', 'export default ({ children }) => <u>{children}</u>;\nexport const useLinkStatus = () => ({});\n');
  assert.match((await drawn('Links')).html, /^<u>Orders<\/u>/);
  gone('.flipbook/app/config.json');
  put('tsconfig.json', '{ "compilerOptions": { "paths": { "@/*": ["./src/*"], "next/link": ["./src/our-link.tsx"] } }, "include": ["src"] }');
  put('src/our-link.tsx', 'export default ({ children }) => <s>{children}</s>;\nexport const useLinkStatus = () => ({});\n');
  assert.match((await drawn('Links')).html, /^<s>Orders<\/s>/);
  put('tsconfig.json', '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } }, "include": ["src"] }');
  gone('src/our-link.tsx');
});

test('without Next.js 13 or newer the parts are not replaced', async () => {
  put('node_modules/next/package.json', '{ "name": "next", "version": "12.3.4" }');
  assert.match((await drawn('Links')).problems[0].message, /node_modules\/next\/image\.js/);
  put('node_modules/next/package.json', JSON.stringify({ name: 'next', ...NEXT }));
  assert.match((await drawn('Links')).html, /^<a class="nav"/);
});

test('fonts in a .js file with JSX, one file in a list and a family the app names itself all work', async () => {
  put('src/old.js', "import { Inter } from 'next/font/google';\nimport localFont from 'next/font/local';\nconst inter = Inter({ subsets: ['latin'] });\nconst own = localFont({ src: [{ path: './own.woff2', weight: '700' }], declarations: [{ prop: 'font-family', value: 'Acme' }] });\nexport const Old = () => <p className={inter.className}><b className={own.className}>B</b></p>;\n");
  put('src/parts.tsx', `${fs.readFileSync(path.join(APP, 'src/parts.tsx'), 'utf8')}export { Old } from './old';\n`);
  const { html, css } = await drawn('Old');
  const [, inter, own] = html.match(/class="(\S+)"><b class="(\S+)">/);
  assert.match(css, new RegExp(`\\.${inter} \\{ font-family: 'Inter', sans-serif;`));
  assert.match(css, new RegExp(`\\.${own} \\{ font-family: 'Acme', sans-serif; font-weight: 700; \\}`));
  assert.match(css, /@font-face \{ font-family: 'Acme';/);
});

test('a font in a route group is drawn, and one outside the app is not read', async () => {
  put("src/(marketing)/it's.woff2", 'grouped');
  fs.mkdirSync(path.join(TMP, '(outside)'), { recursive: true });
  fs.writeFileSync(path.join(TMP, '(outside)', 'secret.woff2'), 'not for a design');
  const parts = fs.readFileSync(path.join(APP, 'src/parts.tsx'), 'utf8');
  put('src/grouped.ts', "import localFont from 'next/font/local';\nexport const grouped = localFont({ src: \"./(marketing)/it's.woff2\" });\nexport const outside = localFont({ src: '../../(outside)/secret.woff2' });\n");
  put('src/parts.tsx', `import { grouped, outside } from './grouped';\n${parts}export const Grouped = () => <p className={grouped.className}><b className={outside.className}>B</b></p>;\n`);
  const { css } = await drawn('Grouped');
  put('src/parts.tsx', parts);
  assert.ok(css.includes(`base64,${Buffer.from('grouped').toString('base64')}`));
  assert.ok(!css.includes(Buffer.from('not for a design').toString('base64')));
  assert.match(css, /url\("\.\.\/\.\.\/\(outside\)\/secret\.woff2"\)/);
});

test('an imported SVG with only a viewBox gets its size from it', async () => {
  put('src/mark.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 12"><path stroke-width="2" d="M0 0h24"/></svg>');
  put('src/parts.tsx', `import mark from './mark.svg';\n${fs.readFileSync(path.join(APP, 'src/parts.tsx'), 'utf8')}export const Mark = () => <><Image src={mark} alt="" /><Image src={mark} alt="" width={48} /></>;\n`);
  assert.match((await drawn('Mark')).html, /^<img alt="" width="24" height="12" [^>]*><img alt="" width="48" src=/);
});

test('a stand-in also answers a package, and an alias in the app\'s bundler config wins', async () => {
  put('.flipbook/app/config.json', '{ "standIns": { "next/navigation": "stand-ins/navigation.ts" } }');
  put('.flipbook/app/stand-ins/navigation.ts', "export const usePathname = () => '/mine';\nexport const useRouter = () => ({ push() {} });\nexport const useParams = () => ({});\nexport const useSearchParams = () => new URLSearchParams();\nexport const useSelectedLayoutSegment = () => null;\nexport const redirect = () => {};\n");
  assert.match((await drawn('Where')).html, />\/mine .*\/mine</);
  gone('.flipbook/app/config.json');
  put('vite.config.js', "import path from 'node:path';\nexport default { resolve: { alias: { 'next/link': path.resolve(__dirname, 'src/our-link.tsx') } } };\n");
  put('src/our-link.tsx', 'export default ({ children }) => <s>{children}</s>;\nexport const useLinkStatus = () => ({});\n');
  clearScanCache();
  assert.match((await drawn('Links')).html, /^<s>Orders<\/s>/);
  gone('vite.config.js');
  gone('src/our-link.tsx');
  clearScanCache();
});

test('the status names the stand-ins in use and the Google fonts that are not loaded', async () => {
  gone('.flipbook/pages');
  openWorkspace(APP);
  clearScanCache();
  assert.equal(S.repoRoot(), APP);
  assert.deepEqual(nextInUse(scanRepo(APP), { standIns: { 'next/image': 'stand-ins/image.tsx' } }), { parts: ['next/link', 'next/navigation', 'next/font/google', 'next/font/local'], webFonts: ['Instrument Sans', 'Inter', 'JetBrains Mono'] });
  await addToLibrary({ ids: ['Links'] });
  const said = JSON.parse((await callTool('flipbook_library', { action: 'status', waitSeconds: 0 })).content[0].text);
  assert.deepEqual(said.nextStandIns.inUse, ['next/link', 'next/image', 'next/navigation', 'next/font/google', 'next/font/local']);
  assert.match(said.nextStandIns.note, /does not load these Google fonts: Instrument Sans, Inter, JetBrains Mono/);
});

test('the guide speaks of the ready stand-ins only in an app that has them', () => {
  assert.match(appGuide(), /write no stand-in for next\/link/);
  assert.match(appGuide(), /NextPath gives the address/);
  put('node_modules/next/package.json', '{ "name": "next", "version": "12.3.4" }');
  assert.doesNotMatch(appGuide(), /NextPath/);
  assert.match(appGuide(), /next\/link \(default: a component that draws an <a>/);
  put('node_modules/next/package.json', JSON.stringify({ name: 'next', ...NEXT }));
});

test('a quoted address in a stylesheet may hold brackets and the other quote', () => {
  const root = path.join(TMP, 'css-addresses');
  fs.mkdirSync(root, { recursive: true });
  const file = path.join(root, 'a.css');
  const body = (text) => designCss(file, { root, base: '/ws', text }).body;
  fs.writeFileSync(file, '');
  assert.equal(body(`a { src: url("./(x)/it's.png"), url('b (1).png'), url( c.png ) }`), `a { src: url("/ws/(x)/it's.png"), url('/ws/b%20(1).png'), url("/ws/c.png") }`);
  const drawing = `a { background: url("data:image/svg+xml,<svg fill='url(#g)'/>") }`;
  assert.equal(body(drawing), drawing);
});
