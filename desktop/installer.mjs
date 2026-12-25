import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export const closeCommand = (script) => script.trim().split(/\r?\n/).join('; ').replaceAll('$', '$$$$');

const LINUX_NEEDS = ['libgtk-3-0', 'libnotify4', 'libnss3', 'libxss1', 'libxtst6', 'xdg-utils', 'libatspi2.0-0', 'libuuid1', 'libsecret-1-0', 'libgbm1', 'libasound2t64 | libasound2'];

const KINDS = {
  win32: {
    name: () => 'Flipbook-Setup.exe',
    target: ({ Platform }) => Platform.WINDOWS.createTarget('nsis'),
    config(work) {
      const include = path.join(work, 'installer.nsh');
      const close = closeCommand(fs.readFileSync(path.join(HERE, 'closeFlipbook.ps1'), 'utf8'));
      fs.writeFileSync(include, `!define CLOSE_FLIPBOOK \`${close}\`\n${fs.readFileSync(path.join(HERE, 'installer.nsh'), 'utf8')}`);
      return { win: { icon: path.join(HERE, 'icon.ico') }, nsis: { oneClick: false, perMachine: false, allowElevation: false, installerLanguages: ['en_US'], installerSidebar: path.join(HERE, 'installerSide.bmp'), packElevateHelper: false, differentialPackage: false, include, uninstallDisplayName: 'Flipbook' } };
    },
  },
  darwin: {
    name: (arch) => `Flipbook-Mac-${arch === 'arm64' ? 'Apple-silicon' : 'Intel'}.dmg`,
    target: ({ Platform }) => Platform.MAC.createTarget('dmg'),
    app: 'Flipbook.app',
    config: () => ({ mac: { icon: path.join(HERE, 'icon.icns'), identity: null }, dmg: { title: 'Flipbook', writeUpdateInfo: false } }),
  },
  linux: {
    name: () => 'Flipbook-Linux.deb',
    target: ({ Platform }) => Platform.LINUX.createTarget('deb'),
    config: () => ({ linux: { icon: path.join(HERE, 'icon.png'), executableName: 'flipbook', category: 'Development', maintainer: 'Adam Heaney <94878093+adameheaney@users.noreply.github.com>', vendor: 'Adam Heaney', synopsis: 'Design your UI with your own agent' }, deb: { packageName: 'flipbook', depends: LINUX_NEEDS } }),
  },
};

export const installerName = (platform = process.platform, arch = process.arch) => KINDS[platform].name(arch);

export async function makeInstaller({ from, to, version }) {
  const builder = await import('electron-builder');
  const kind = KINDS[process.platform];
  const name = installerName();
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'flipbook-installer-'));
  try {
    await builder.build({
      projectDir: HERE,
      prepackaged: path.join(from, kind.app ?? ''),
      publish: 'never',
      targets: kind.target(builder),
      config: {
        appId: 'app.flipbook.desktop',
        productName: 'Flipbook',
        copyright: 'Copyright 2026 Adam Heaney',
        artifactName: name,
        extraMetadata: { name: 'flipbook', version, author: { name: 'Adam Heaney' }, description: 'Design your UI with your own agent', homepage: 'https://github.com/adameheaney/flipbook' },
        directories: { output: work, buildResources: HERE },
        ...kind.config(work),
      },
    });
    const made = path.join(to, name);
    fs.copyFileSync(path.join(work, name), made);
    return made;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}
