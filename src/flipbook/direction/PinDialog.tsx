import { useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { IMAGE_ACCEPT, imageProblem, imageUrl, titleFromFile, uploadImage, uploadName, type Pin } from '../../board';
import { picturePath } from '../../viewAddress';
import { httpLink, type Catalog, type Entry } from '../../directionCatalog';
import { Image, X } from '../icons';
import { inDesktop } from '../shell/desktop';
import { undoSaid } from '../shell/undoing';
import { Button, Dialog, Field, TextLink } from '../ui';
import { AboutIdea, OutLink } from './IdeaDialog';
import type { BoardTools } from './useBoard';

export type PinWords = { image: string; title: string; link: string; note: string };
export type Given = { pin?: Pin; file?: File; link?: string; words?: PinWords };
type Props = { given: Given; entry?: Entry; ideas: { data: Catalog | null; error: string; again: () => Promise<void> }; board: BoardTools; close: (left?: PinWords) => void };

export function PinDialog({ given, entry, ideas, board, close }: Props) {
  const catalog = ideas.data;
  const { pin } = given;
  const pick = pin?.kind === 'pick';
  const had = pin?.image && !pin.imageMissing ? pin.image : '';
  const [image, setImage] = useState(given.words?.image ?? had);
  const [title, setTitle] = useState(given.words?.title ?? pin?.title ?? '');
  const [link, setLink] = useState(given.words?.link ?? pin?.link ?? given.link ?? '');
  const [note, setNote] = useState(given.words?.note ?? pin?.note ?? '');
  const [problem, setProblem] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [over, setOver] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const named = useRef(Boolean(pin?.title || given.words?.title));
  const took = useRef<File | null>(null);
  const first = useRef<HTMLTextAreaElement | HTMLInputElement>(null);
  useEffect(() => {
    if (!pin) first.current?.focus();
  }, [pin]);
  const take = async (given: File) => {
    const name = uploadName(given);
    const wrong = imageProblem({ name, size: given.size });
    setProblem(wrong);
    if (wrong) return;
    setBusy('image');
    try {
      setImage(await uploadImage(given, name));
      const guess = titleFromFile(given.name || '');
      if (!named.current && guess) setTitle(guess);
    } catch (e) {
      setProblem(undoSaid(e));
    }
    setBusy('');
  };
  useEffect(() => {
    if (!given.file || took.current === given.file) return;
    took.current = given.file;
    void take(given.file);
  });
  const badLink = link.trim() && !httpLink(link) ? 'A web address starts with http:// or https://' : '';
  const changed = !pin || title !== pin.title || note !== pin.note || link !== (pin.link ?? '') || image !== had;
  const ready = changed && (pick || (title.trim() && !badLink)) && !busy;
  const typed = pin ? changed : Boolean(image || title.trim() || note.trim());
  const leave = () => busy !== 'save' && close(typed ? { image, title, link, note } : undefined);
  const save = async () => {
    if (!ready) return;
    setBusy('save');
    setError('');
    try {
      const find = { id: pin?.id, title, note, ...(link !== (pin?.link ?? '') ? { link: link.trim() } : {}), ...(image !== had ? { image } : {}) };
      await board.save(pick ? { id: pin.id, note } : find, pin ? 'Saved' : `Added ${title.trim()} to your board`);
      close();
    } catch (e) {
      setError(undoSaid(e));
      setBusy('');
    }
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOver(false);
    const dropped = e.dataTransfer.files[0];
    if (dropped) void take(dropped);
  };
  return (
    <Dialog
      open
      title={pin?.title ?? 'Add your own'}
      onClose={leave}
      actions={
        <>
          <Button aria-disabled={busy === 'save' || undefined} onClick={leave}>{changed || !pin ? 'Cancel' : 'Close'}</Button>
          <Button look="main" busy={busy === 'save'} disabled={!ready} onClick={() => void save()}>{pin ? 'Save' : 'Add to your board'}</Button>
        </>
      }
    >
      {pick && entry && catalog && <AboutIdea entry={entry} catalog={catalog} />}
      {pick && !catalog && (ideas.error ? <p role="alert">Explore ideas didn’t load. <TextLink onClick={() => void ideas.again()}>Try again</TextLink></p> : <div className="fb-media" role="status" aria-label="Reading the idea"><i className="fb-sk" /></div>)}
      {pick && !entry && catalog && <p>This idea isn’t in Explore ideas any more. Your agent still sees its name and your note.</p>}
      {!pick && (
        <div className="fb-pin-image" data-over={over || undefined} onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
          {image ? (
            <>
              <a href={inDesktop() ? picturePath(image, title) : imageUrl(image)} target="_blank" rel="noreferrer noopener" aria-label={inDesktop() ? 'Open the picture in its own window' : 'Open the picture in a new tab'}><img src={imageUrl(image)} alt="" /></a>
              <Button icon={X} onClick={() => setImage('')}>Remove the picture</Button>
            </>
          ) : (
            <>
              <p>Drop a picture here, paste one, or</p>
              <Button icon={Image} busy={busy === 'image'} onClick={() => file.current?.click()}>Choose a picture</Button>
            </>
          )}
          <input ref={file} type="file" accept={IMAGE_ACCEPT} hidden onChange={(e) => { const chosen = e.target.files?.[0]; e.target.value = ''; if (chosen) void take(chosen); }} />
        </div>
      )}
      {!pick && problem && <p role="alert" className="fb-bad">{problem}</p>}
      {!pick && pin?.imageMissing && !image && <p className="fb-bad">Its picture, board/{pin.image}, isn’t in your workspace any more.</p>}
      {!pick && <Field ref={first} label="Title" value={title} onChange={(v) => { named.current = true; setTitle(v); }} maxLength={120} placeholder="A pricing table with quiet lines" onEnter={() => void save()} />}
      {!pick && <Field label="Link (optional)" inputMode="url" value={link} onChange={setLink} maxLength={300} placeholder="https://" error={badLink || undefined} onEnter={() => void save()} />}
      {pin?.link && httpLink(pin.link) && link === pin.link && <OutLink href={pin.link} />}
      <Field label="What you like about it (optional)" rows={3} help="Your agent reads this to choose what matters for a design." value={note} onChange={setNote} maxLength={1000} error={error || undefined} onEnter={() => void save()} />
    </Dialog>
  );
}
