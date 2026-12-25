import { useState } from 'react';
import { useDoing } from '../item/useDoing';
import { Download, Image, Send } from '../icons';
import { useTools } from '../shell/context';
import { inDesktop } from '../shell/desktop';
import { Button, Dialog, IconButton, Segments } from '../ui';
import { fileAsk, fileName, lostLine, pictureAsk, shareable, type Scope, type Sharing } from './sharing';

const again = async () => {};

async function save(blob: Blob, name: string): Promise<boolean> {
  const url = URL.createObjectURL(blob);
  const desktop = inDesktop();
  const saved = desktop ? fetch('/saved').then((r) => r.json()) : null;
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  try {
    return desktop ? Boolean((await saved)?.saved) : true;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

async function joined(images: string[]): Promise<Blob> {
  const parts = await Promise.all(images.map(async (data) => createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(...parts.map((p) => p.width)), height: parts.reduce((sum, p) => sum + p.height, 0) });
  const pen = canvas.getContext('2d')!;
  let y = 0;
  for (const part of parts) {
    pen.drawImage(part, 0, y);
    y += part.height;
  }
  return new Promise((done, failed) => canvas.toBlob((blob) => (blob ? done(blob) : failed(new Error('The picture could not be made.'))), 'image/png'));
}

export function Share({ sharing }: { sharing: Sharing }) {
  const { api, toasts } = useTools();
  const { busy, doing } = useDoing(again);
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<Scope>('all');
  const { cards, at, title } = sharing;
  const ready = shareable(cards);
  const card = ready.find((c) => c.id === at);
  const several = ready.length > 1;
  const desktop = inDesktop();
  const told = (text: string, saved: boolean) => {
    if (!saved) return;
    setOpen(false);
    toasts.show({ text, ...(desktop ? { action: { label: 'Show in folder', run: () => fetch('/saved', { method: 'POST' }) } } : {}) });
  };
  const asFile = () =>
    void doing('file', async () => {
      const { html, missing } = await api.post<{ html: string; missing: string[] }>('share', fileAsk(sharing, several ? scope : 'one'));
      told(lostLine(missing) || 'Saved. Send the file to anyone', await save(new Blob([html], { type: 'text/html' }), fileName(title, 'html')));
    });
  const asPicture = () =>
    void doing('picture', async () => {
      const { images, cut } = await api.post<{ images: string[]; cut: boolean }>('share/picture', pictureAsk(sharing));
      told(cut ? 'Saved the top part. The design is too tall for one picture' : 'Picture saved', await save(await joined(images), fileName(title, 'png')));
    });
  return (
    <>
      <IconButton label="Share" icon={Send} disabled={!card} onClick={() => setOpen(true)} />
      <Dialog open={open} title={`Share ${title}`} onClose={() => !busy && setOpen(false)} actions={
        <>
          {desktop && <Button icon={Image} busy={busy === 'picture'} disabled={busy === 'file'} onClick={asPicture}>Save as a picture</Button>}
          <Button look="main" icon={Download} busy={busy === 'file'} disabled={busy === 'picture'} onClick={asFile}>Save as a file</Button>
        </>
      }>
        {several && card && <Segments label="What to share" value={scope} onChange={setScope} options={[{ id: 'all', label: `All ${ready.length} options` }, { id: 'one', label: card.tag === 'Now' ? 'Only what you have now' : `Only ${card.tag}` }]} />}
        <p>The file opens in any browser, with nothing to install, and the design works as it does here. Send it however you like.</p>
        <p>It holds the design’s code, and the code of any of your app’s components in it. Share it only with people who may see that.</p>
        {desktop ? <p>A picture shows only what you see now. It is best for a chat or a phone.</p> : <p>The desktop app can also save a picture.</p>}
      </Dialog>
    </>
  );
}
