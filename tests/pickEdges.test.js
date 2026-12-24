import { TMP } from './setup.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import { callTool } from '../server/mcp/tools.js';
import { clearScanCache } from '../server/scan/scan.js';
import { libraryNow } from '../server/app/library.js';
import { leftOutList } from '../server/app/candidates.js';

const APP = path.join(TMP, 'edges-app');
const put = (rel, text) => {
  const file = path.join(APP, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const library = async (args) => JSON.parse((await callTool('flipbook_library', args)).content[0].text);
const stateOf = (name) => libraryNow().entries.find((e) => e.component.name === name)?.state;
const own = (kind, name, spec) => {
  fs.mkdirSync(S.artifactDir(kind, name), { recursive: true });
  S.writeText(path.join(S.artifactDir(kind, name), `${name}.tsx`), `export const ${name} = () => <div />;\n`);
  S.writeText(path.join(S.artifactDir(kind, name), `${name}.demo.tsx`), `import { ${name} } from './${name}';\nexport default () => <${name} />;\n`);
  S.saveSpec(kind, name, { name, kind, description: 'Mine', status: 'approved', ...spec });
};

before(() => {
  put('package.json', '{ "name": "edges", "dependencies": { "react": "19", "vue": "3" } }');
  put('src/main.tsx', "import { createRoot } from 'react-dom/client';\nimport { Shell } from './shell/Shell';\ncreateRoot(document.body).render(<Shell />);\n");
  put('src/shell/Shell.tsx', "import { useState } from 'react';\nimport { Button } from '../ui/Button';\nimport { Dialog } from '../ui/Dialog';\nimport { Row } from '../ui/Row';\nexport function Shell() {\n  const [at] = useState('a');\n  return <div><nav><Button>Go</Button></nav><main>{at === 'a' && <Dialog title=\"Hi\"><Row title=\"One\" /></Dialog>}</main></div>;\n}\n");
  put('src/ui/Button.tsx', 'export const Button = ({ children }: { children: React.ReactNode }) => <button>{children}</button>;\n');
  put('src/ui/Dialog.tsx', 'export const Dialog = ({ title, children }: { title: string; children?: React.ReactNode }) => <dialog open aria-label={title}>{children}</dialog>;\n');
  put('src/ui/Row.tsx', 'export const Row = ({ title }: { title: string }) => <div>{title}</div>;\n');
  put('src/ui/Meter.vue', '<script setup lang="ts">\ndefineProps<{ amount: number }>()\n</script>\n<template><b>{{ amount }}</b></template>\n');
  put('.flipbook/app/preview.tsx', 'export const Preview = ({ children }) => children;\n');
  S.setWorkspace(APP);
  S.init();
  clearScanCache();
  own('component', 'Dialog', {});
});
after(() => S.setWorkspace(null));

test('a pick that links nothing leaves nothing else out', async () => {
  const said = await library({ action: 'add', ids: ['Dialog'] });
  assert.equal(said.added, 0);
  assert.equal(stateOf('Row'), 'new');
});

test('a component that needs a stand-in keeps saying so after a pick, and has no Add button', async () => {
  assert.equal(stateOf('Meter'), 'needs a stand-in');
  await library({ action: 'add', ids: ['Button'] });
  assert.equal(stateOf('Row'), 'left out');
  assert.equal(stateOf('Meter'), 'needs a stand-in');
  const names = () => leftOutList(libraryNow()).map((c) => c.name);
  assert.ok(names().includes('Row') && !names().includes('Meter'));
  await library({ action: 'add', exclude: ['Meter'] });
  assert.ok(!names().includes('Meter'), 'also once it is left out by hand');
});

test('a frame that takes no children is not put back as the app shell', async () => {
  own('shell', 'Shell', { replaces: { file: 'src/shell/Shell.tsx', export: 'Shell' } });
  const said = await library({ action: 'built', ids: ['Shell'] });
  assert.match(JSON.stringify(said), /does not take its screen as children/);
  assert.equal(S.getArtifact('shell', 'Shell').spec.link, undefined);
});
