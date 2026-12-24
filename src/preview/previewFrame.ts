export const KEY_USERS = 'input, textarea, select, button, a[href], summary, [contenteditable], [tabindex], [role="button"], [role="textbox"]';

const TEXT_USERS = 'input, textarea, select, [contenteditable], [role="textbox"]';

export function shouldForwardKey(e: { key: string; ctrlKey?: boolean; metaKey?: boolean; defaultPrevented: boolean; isComposing?: boolean; target: unknown }): boolean {
  if (e.defaultPrevented || e.isComposing) return false;
  if (e.key === 'Escape') return true;
  const el = e.target as { closest?: (selector: string) => unknown } | null;
  if (e.ctrlKey || e.metaKey) {
    const key = e.key.toLowerCase();
    if (key === 'k') return true;
    if (key === 'z' || key === 'y') return !el?.closest?.(TEXT_USERS);
  }
  return !el?.closest?.(KEY_USERS);
}
