const THIS_MACHINE = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;

export const forThisMachine = (req) => THIS_MACHINE.test(String(req.headers.host || ''));

export function fromFlipbook(req) {
  const origin = req.headers?.origin;
  if (origin) {
    try {
      return new URL(origin).host === req.headers.host;
    } catch {
      return false;
    }
  }
  const site = req.headers?.['sec-fetch-site'];
  return !site || site === 'same-origin' || site === 'none';
}

function refuse(res) {
  res.statusCode = 403;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ error: 'This request did not come from Flipbook.' }));
  return true;
}

export function refuseForeign(req, res) {
  if (req.method === 'GET' || req.method === 'HEAD' || fromFlipbook(req)) return false;
  return refuse(res);
}

export function refuseCrossSite(req, res) {
  const site = req.headers?.['sec-fetch-site'];
  if (site !== 'cross-site' && site !== 'same-site') return false;
  return refuse(res);
}
