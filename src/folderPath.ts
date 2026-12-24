export const isFullPath = (text: string) => /^([a-zA-Z]:[\\/]|\\\\[^\\]|\/)/.test(text.trim());

export function typedFolder(text: string): { exact: string; parent: string; prefix: string } | null {
  const t = text.trim();
  if (!isFullPath(t)) return null;
  const cut = Math.max(t.lastIndexOf('\\'), t.lastIndexOf('/'));
  const parentRaw = t.slice(0, cut + 1);
  const parent = /^[a-zA-Z]:$/.test(parentRaw) ? `${parentRaw}\\` : parentRaw;
  return { exact: t, parent, prefix: t.slice(cut + 1) };
}

export function startingWith<T extends { name: string }>(folders: T[], prefix: string): T[] {
  const p = prefix.toLowerCase();
  return p ? folders.filter((f) => f.name.toLowerCase().startsWith(p)) : folders;
}
