export type System = 'windows' | 'mac' | 'linux';
export type Installer = System | 'macIntel';

export const SITE = 'https://useflipbook.app/';
export const REPO = 'https://github.com/adameheaney/flipbook';
export const OUT: boolean = false;
export const VISITS = '5ebd4b65e827413aa72826b3a7a5db78';
export const LICENSE = `${REPO}/blob/main/LICENSE.md`;

const LATEST = `${REPO}/releases/latest/download`;
export const LINKS: Record<Installer, string> = {
  windows: `${LATEST}/Flipbook-Setup.exe`,
  mac: `${LATEST}/Flipbook-Mac-Apple-silicon.dmg`,
  macIntel: `${LATEST}/Flipbook-Mac-Intel.dmg`,
  linux: `${LATEST}/Flipbook-Linux.deb`,
};

export const PROMPT = `Install Flipbook on this computer and connect yourself to it. It's a design tool that runs on my computer.

The steps are here. Read them first, and tell me what you're about to do:
${REPO}/blob/main/docs/install-with-an-agent.md

It isn't signed yet, so if my computer stops it, tell me what to press. Don't turn off any protection.`;

export const SIZES: Record<System, string> = { windows: '123 MB', mac: '140 MB', linux: '129 MB' };
export const SPACE = '460 MB';
