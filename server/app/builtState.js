export function builtState({ kind, hasCode, spec }, hasApp) {
  if (!hasApp || !hasCode || kind === 'page') return null;
  if (spec.link) return 'live';
  return spec.status === 'approved' && spec.approvedFrom ? 'waiting' : null;
}
