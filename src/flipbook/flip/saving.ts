import { useTools } from '../shell/context';
import { inDesktop } from '../shell/desktop';

export async function save(blob: Blob, name: string): Promise<string> {
  const url = URL.createObjectURL(blob);
  const at = `/saved?of=${encodeURIComponent(url)}`;
  const saved = inDesktop() ? fetch(at).then((r) => r.json() as Promise<{ saved: string }>) : null;
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  try {
    const how = saved ? (await saved).saved : 'completed';
    if (how !== 'completed' && how !== 'cancelled') throw new Error('The file could not be saved. Check that there is room for it, then try again.');
    return how === 'completed' ? at : '';
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

export function useSaved(close: () => void) {
  const { toasts } = useTools();
  return (text: string, saved: string) => {
    if (!saved) return;
    close();
    toasts.show({ text, ...(inDesktop() ? { action: { label: 'Show in folder', run: () => fetch(saved, { method: 'POST' }) } } : {}) });
  };
}
