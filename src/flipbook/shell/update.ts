export type Notes = { about: string; groups: { title: string; items: string[] }[] };
export type Update = { version: string; notes: Notes | null; size: number };

const NEXT: Record<string, string> = {
  win32: 'The installer closes Flipbook, then puts the new version in its place.',
  darwin: 'Quit Flipbook, then drag the new one into Applications and choose Replace.',
  linux: 'Quit Flipbook, then install the file that opened. It’s in your Downloads.',
};
export const nextStep = (platform: string) => NEXT[platform] ?? '';
export const megabytes = (bytes: number) => `${Math.max(1, Math.round(bytes / 1_000_000))} MB`;

export async function askUpdate(open = false): Promise<string> {
  const res = await fetch(open ? '/update?open' : '/update', { method: 'POST' });
  const { platform, error } = (await res.json()) as { platform?: string; error?: string };
  if (!res.ok) throw new Error(error || 'Flipbook didn’t answer.');
  return platform ?? '';
}
