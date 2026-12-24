import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export const closeCommand = (script) => script.trim().split(/\r?\n/).join('; ').replaceAll('$', '$$$$');

export async function makeInstaller({ from, to, version }) {
  const { Platform, build } = await import('electron-builder');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'flipbook-installer-'));
  try {
    const include = path.join(work, 'installer.nsh');
    const close = closeCommand(fs.readFileSync(path.join(HERE, 'closeFlipbook.ps1'), 'utf8'));
    fs.writeFileSync(include, `!define CLOSE_FLIPBOOK \`${close}\`\n${fs.readFileSync(path.join(HERE, 'installer.nsh'), 'utf8')}`);
    await build({
      projectDir: HERE,
      prepackaged: from,
      publish: 'never',
      targets: Platform.WINDOWS.createTarget('nsis'),
      config: {
        appId: 'app.flipbook.desktop',
        productName: 'Flipbook',
        copyright: 'Copyright 2026 Adam Heaney',
        extraMetadata: { name: 'flipbook', version, author: { name: 'Adam Heaney' }, description: 'Design your UI with your own agent' },
        directories: { output: work, buildResources: HERE },
        win: { icon: path.join(HERE, 'icon.ico') },
        nsis: { oneClick: true, perMachine: false, createDesktopShortcut: false, packElevateHelper: false, differentialPackage: false, include, uninstallDisplayName: 'Flipbook', artifactName: 'Flipbook-Setup.${ext}' },
      },
    });
    const made = path.join(to, 'Flipbook-Setup.exe');
    fs.copyFileSync(path.join(work, 'Flipbook-Setup.exe'), made);
    return made;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}
