const HOST = 'http://flow.invalid';

export function flowPath(to, from = '/') {
  let url;
  try {
    url = new URL(String(to), new URL(from, HOST));
  } catch {
    return null;
  }
  if (url.origin !== HOST) return null;
  let { pathname } = url;
  try {
    pathname = decodeURI(pathname);
  } catch {
  }
  return pathname.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1');
}

const OPEN = /^\[.+\]$/;

function fits(path, pattern) {
  const [is, wants] = [path.split('/'), pattern.split('/')];
  return is.length === wants.length && wants.every((part, i) => part === is[i] || (OPEN.test(part) && is[i] !== ''));
}

export const pageAt = (pages, path) => pages.find((p) => p.path === path) ?? pages.find((p) => fits(path, p.path));
