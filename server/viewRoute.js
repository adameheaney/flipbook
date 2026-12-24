import { VIEW_PREFIX } from './viewAddress.js';

export const VIEW_PAGE = '/preview/view.html';

export function viewRewrite(method, url) {
  if (method !== 'GET' && method !== 'HEAD') return null;
  const raw = String(url || '');
  const at = raw.search(/[?#]/);
  const pathname = at < 0 ? raw : raw.slice(0, at);
  if (!pathname.startsWith(VIEW_PREFIX)) return null;
  const query = at < 0 || raw[at] === '#' ? '' : raw.slice(at).split('#')[0];
  return `${VIEW_PAGE}${query}`;
}

export function viewMiddleware() {
  return (req, res, next) => {
    const to = viewRewrite(req.method, req.url);
    if (to) req.url = to;
    next();
  };
}
