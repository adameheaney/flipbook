import path from 'node:path';

const FULL = ['ENOSPC', 'EDQUOT'];
const HELD = ['EPERM', 'EACCES', 'EBUSY'];

function whatHappened(e) {
  const file = e.path || e.dest ? path.basename(String(e.path || e.dest)) : 'a file';
  if (FULL.includes(e.code)) return `The disk is full, so Flipbook could not save ${file}. Free some space, then try again.`;
  if (HELD.includes(e.code)) return `Flipbook may not change ${file} right now. Another program may have it open, or the folder may not allow it.`;
  if (e.code === 'EROFS') return `Flipbook could not save ${file}: that disk can only be read.`;
  return '';
}

export function saidOf(e) {
  const said = (e?.syscall && whatHappened(e)) || String(e?.message || e);
  const left = e?.notPutBack ?? [];
  return left.length ? `${said} Part of the change is left behind, because these files could not be put back either: ${left.slice(0, 5).join(', ')}${left.length > 5 ? ` and ${left.length - 5} more` : ''}.` : said;
}
