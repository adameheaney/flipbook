export const UPDATE = '/update';
const REPO = 'adameheaney/flipbook';
export const LATEST = `https://api.github.com/repos/${REPO}/releases/latest`;
const FILES = `https://github.com/${REPO}/releases/download/`;
const NEWS = 'https://adameheaney.github.io/flipbook/changelog/';
const AGAIN_MS = 6 * 60 * 60 * 1000;
const RETRY_MS = 30 * 60 * 1000;

const parts = (version) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version ?? '')?.slice(1).map(Number);

export function isNewer(there, here) {
  const [a, b] = [parts(there), parts(here)];
  if (!a || !b) return false;
  const at = a.findIndex((n, i) => n !== b[i]);
  return at >= 0 && a[at] > b[at];
}

export function installerFor(platform = process.platform, arch = process.arch, translated = false) {
  if (platform === 'win32') return 'Flipbook-Setup.exe';
  if (platform === 'darwin') return arch === 'arm64' || translated ? 'Flipbook-Mac-Apple-silicon.dmg' : 'Flipbook-Mac-Intel.dmg';
  return platform === 'linux' ? 'Flipbook-Linux.deb' : '';
}

export function updateIn(release, { version, installer }) {
  const url = release?.assets?.find((file) => file.name === installer)?.browser_download_url;
  if (!isNewer(release?.tag_name, version) || !url?.startsWith(FILES)) return null;
  const newer = release.tag_name.replace(/^v/, '');
  return { version: newer, url, news: `${NEWS}#v${newer}` };
}

export function createUpdates({ version, installer, ask, now = Date.now }) {
  let found = null;
  let next = 0;
  let asking = null;
  const look = async () => {
    try {
      const res = await ask(LATEST);
      if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
      found = updateIn(await res.json(), { version, installer });
      next = now() + AGAIN_MS;
    } catch {
      next = now() + RETRY_MS;
    }
  };
  return async () => {
    if (now() >= next) await (asking ??= look().finally(() => (asking = null)));
    return found;
  };
}
