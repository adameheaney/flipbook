export type PinType = 'flavor' | 'library' | 'reference' | 'pattern';
export type Pin = {
  id: string;
  kind: 'pick' | 'find';
  title: string;
  note: string;
  link?: string;
  image?: string;
  source?: string;
  imageMissing?: boolean;
  pick?: string;
  type?: PinType;
  line?: string;
  missing?: boolean;
};
export type Board = { pins: Pin[]; problems: string[]; broken?: boolean };

export const IMAGE_ACCEPT = '.png,.jpg,.jpeg,.webp,.gif,.svg';
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;

const IMAGE_FILE = /\.(png|jpe?g|webp|gif|svg)$/i;
const PASTED: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' };

export const imageUrl = (name: string) => `/api/board/image/${encodeURIComponent(name)}`;

export function imageProblem(file: { name: string; size: number }): string {
  if (!IMAGE_FILE.test(file.name)) return 'A mood board image is a png, jpg, webp, gif or svg file.';
  if (file.size > IMAGE_MAX_BYTES) return 'A mood board image is at most 5 MB: larger ones are more than an agent can open. Save a smaller copy and pin that.';
  if (!file.size) return 'That image is empty.';
  return '';
}

export function uploadName(file: { name?: string; type?: string }): string {
  const name = String(file.name || '').trim();
  if (IMAGE_FILE.test(name)) return name;
  const ext = PASTED[String(file.type || '').toLowerCase()];
  return ext ? `pasted.${ext}` : name;
}

export function titleFromFile(name: string): string {
  const stem = name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!stem || /^(pasted|image|screenshot)( \d+)*$/i.test(stem)) return '';
  return stem.charAt(0).toUpperCase() + stem.slice(1);
}

export function hostOf(link: string): string {
  try {
    return new URL(link).host.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export const pinnedPick = (pins: Pin[], id: string): Pin | undefined => pins.find((p) => p.kind === 'pick' && p.pick === id);

export async function uploadImage(file: Blob, name: string): Promise<string> {
  const res = await fetch(`/api/board/image?name=${encodeURIComponent(name)}`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
  const data = await res.json().catch(() => ({ error: `Request failed (${res.status})` }));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data.image as string;
}
