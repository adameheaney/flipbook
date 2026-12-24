export function setAt(raw: any, path: string, leaf: any | undefined) {
  const next = JSON.parse(JSON.stringify(raw));
  const keys = path.split('.');
  let node = next;
  for (const k of keys.slice(0, -1)) node = node[k] = node[k] && typeof node[k] === 'object' && !('$value' in node[k]) ? node[k] : {};
  const last = keys[keys.length - 1];
  if (leaf === undefined) delete node[last];
  else node[last] = leaf;
  return next;
}

export function leafAt(raw: any, path: string): Record<string, unknown> {
  let node = raw;
  for (const k of path.split('.')) node = node?.[k];
  return node && typeof node === 'object' ? node : {};
}
