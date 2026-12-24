export function toComponentName(input: string): string {
  const words = input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  const joined = words.map((w) => w[0].toUpperCase() + w.slice(1)).join('');
  return joined.replace(/^[0-9]+/, '').replace(/^[a-z]/, (c) => c.toUpperCase());
}

export function renamedTo(label: string, which: 'undo' | 'redo'): { from: string; to: string } | null {
  const m = /^Renamed ([A-Za-z0-9]+) to ([A-Za-z0-9]+)$/.exec(label);
  if (!m) return null;
  return which === 'undo' ? { from: m[2], to: m[1] } : { from: m[1], to: m[2] };
}

export const kebab = (text: string) => text.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, "");
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
