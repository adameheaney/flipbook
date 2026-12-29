import { useState, useSyncExternalStore } from 'react';
import { useDoing } from '../item/useDoing';
import { Download, Image, Send } from '../icons';
import { addressOf, placeOf } from '../shell/address';
import { buildAsk } from '../shell/asks';
import { useDoor, useLive, useTools } from '../shell/context';
import { inDesktop } from '../shell/desktop';
import { Button, Dialog, IconButton, Segments, TextLink } from '../ui';
import { drawWhichOne } from './drawWhichOne';
import { buildOf, choiceAsks, drawnChoices, fileAsk, fileName, lostLine, pictureAsk, shareable, type Scope, type Sharing } from './sharing';
import { ForAgent, useToAgent } from '../shell/ForAgent';

const again = async () => {};

async function save(blob: Blob, name: string): Promise<string> {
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

const bitmapOf = async (data: string) => createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
const pngOf = (canvas: HTMLCanvasElement) => new Promise<Blob>((done, failed) => canvas.toBlob((blob) => (blob ? done(blob) : failed(new Error('The picture could not be made.'))), 'image/png'));

async function joined(images: string[]): Promise<Blob> {
  const parts = await Promise.all(images.map(bitmapOf));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(...parts.map((p) => p.width)), height: parts.reduce((sum, p) => sum + p.height, 0) });
  const pen = canvas.getContext('2d')!;
  let y = 0;
  for (const part of parts) {
    pen.drawImage(part, 0, y);
    y += part.height;
  }
  return pngOf(canvas);
}

export function Share({ sharing }: { sharing: Sharing }) {
  const { api, toasts, credit } = useTools();
  const credited = useSyncExternalStore(credit.subscribe, credit.get);
  const { busy, doing } = useDoing(again);
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<Scope>('all');
  const { project, runs, workspace } = useLive();
  const toAgent = useToAgent();
  const { cards, at, title, kind, name, runId } = sharing;
  const ready = shareable(cards);
  const card = ready.find((c) => c.id === at);
  const build = buildOf(card, project?.artifacts.find((a) => a.kind === kind && a.name === name), runs.find((r) => r.id === runId));
  useDoor('share', () => (card ? setOpen(true) : toasts.show({ text: `${title} isn’t ready to share yet` })));
  const several = ready.length > 1;
  const desktop = inDesktop();
  const told = (text: string, saved: string) => {
    if (!saved) return;
    setOpen(false);
    toasts.show({ text, ...(desktop ? { action: { label: 'Show in folder', run: () => fetch(saved, { method: 'POST' }) } } : {}) });
  };
  const asFile = () =>
    void doing('file', async () => {
      const { html, ...lost } = await api.post<{ html: string; missing: string[]; left: string[] }>('share', fileAsk(sharing, several ? scope : 'one', credited));
      told(lostLine(lost) || 'Saved. Send the file to anyone', await save(new Blob([html], { type: 'text/html' }), fileName(title, 'html')));
    });
  const choices = shareable(sharing.choices).length;
  const which = several && scope === 'all' && choices > 1;
  const asWhichOne = async () => {
    const asks = choiceAsks(sharing);
    const { drawn, left } = drawnChoices(await Promise.allSettled(asks.map(async ({ tag, name: named, ask }) => {
      const { images } = await api.post<{ images: string[] }>('share/picture', ask);
      return { tag, name: named, picture: await bitmapOf(images[0]) };
    })), asks.map((a) => a.tag));
    const canvas = await drawWhichOne(drawn, { theme: sharing.theme, credit: credited });
    told(lostLine({ missing: [], left }) || 'Picture saved', await save(await pngOf(canvas), fileName(`${title}, which one`, 'png')));
  };
  const asPicture = () =>
    void doing('picture', async () => {
      if (which) return asWhichOne();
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
        <p>It holds the design’s code. If it uses your app’s components, it also holds their code, the sample data and the .env settings they read. Share it only with people who may see that.</p>
        {workspace?.current.path && <p>Working with someone who has Flipbook? Commit your .flipbook folder and they see your approved designs in their own. <TextLink href={addressOf(placeOf('help', { tab: 'together' }))}>How it works</TextLink></p>}
        {desktop ? <p>{which ? `A picture shows ${choices < ready.length ? `the ${choices} options of this question` : `all ${choices}`} together and asks “Which one?” It is best for a post or a chat.` : 'A picture shows one example of this design. It is best for a chat or a phone.'}</p> : <p>The desktop app can also save a picture.</p>}
        {build && (
          <section className="fb-share-build">
            <h3>Build it in your app</h3>
            {build === 'ask' ? (
              <>
                <p>Ask your agent. It builds the approved design in your app’s own code, with your app’s own components and tokens.</p>
                <ForAgent onClick={() => {
                  setOpen(false);
                  void toAgent(buildAsk(kind, name));
                }} />
              </>
            ) : (
              <p>{build === 'built' ? 'This one is already in your app.' : 'Approve a design first. Then your agent can build it.'}</p>
            )}
          </section>
        )}
      </Dialog>
    </>
  );
}
