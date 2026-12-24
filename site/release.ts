export type System = 'windows' | 'mac' | 'linux';

export const SITE = 'https://adameheaney.github.io/flipbook/';
export const REPO = 'https://github.com/adameheaney/flipbook';
export const LICENSE = `${REPO}/blob/main/LICENSE.md`;

export const PROMPT = `Install Flipbook on this computer for me.

[Placeholder: the steps go here]
[Placeholder: download link]`;

export const LINKS: Record<System, string> = {
  windows: '#placeholder-windows-download',
  mac: '#placeholder-mac-download',
  linux: '#placeholder-linux-download',
};

export const SIZES: Record<System, string> = { windows: '[size]', mac: '[size]', linux: '[size]' };
export const SPACE = '[Placeholder: space needed]';
