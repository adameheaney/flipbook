import { useState } from 'react';
import { httpLink, type Entry } from '../../directionCatalog';
import type { PinType } from '../../board';
import { useTools } from '../shell/context';
import { undoSaid } from '../shell/undoing';
import { Button, Dialog, Field } from '../ui';

const NAME: Record<PinType, string> = { flavor: 'Warm editorial', library: 'Our own kit', reference: 'A product you admire', pattern: 'Folding sidebar' };
const TELL: Record<PinType, string> = {
  flavor: 'Layout, density, type, shape, color, depth, motion, and what to avoid. Firm choices work best.',
  library: 'What to rebuild from it: the parts and their states, keyboard and focus, the look, and what to avoid.',
  reference: 'What to borrow: layout, density, type, shape, color, motion, and what to avoid.',
  pattern: 'What moves first, where it travels, how the page reacts, how fast, and what is shown with reduced motion.',
};

export type IdeaWords = { name: string; link: string; line: string; guidance: string };
export type IdeaAsk = { type: PinType; entry: Entry | null; words?: IdeaWords };
type Props = { ask: IdeaAsk; put: (words: IdeaWords) => void; close: () => void; saved: (id: string, step?: string) => Promise<void> };

export function IdeaForm({ ask, put, close, saved }: Props) {
  const { api } = useTools();
  const { type, entry } = ask;
  const words = ask.words ?? { name: entry?.name ?? '', link: (entry && 'link' in entry.data && entry.data.link) || '', line: entry?.line ?? '', guidance: entry?.data.guidance ?? '' };
  const { name, link, line, guidance } = words;
  const set = (key: keyof IdeaWords) => (value: string) => {
    if (!busy) put({ ...words, [key]: value });
  };
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const badLink = link.trim() && !httpLink(link) ? 'A web address starts with http:// or https://' : '';
  const ready = name.trim() && guidance.trim() && !badLink;
  const save = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError('');
    try {
      const { entry: got, step } = await api.put<{ entry: { id: string }; step?: string }>('flavors', { type, id: entry?.id, name, line, guidance, ...(type === 'flavor' ? {} : { link: link.trim() }) });
      await saved(got.id, step);
    } catch (e) {
      setError(undoSaid(e));
      setBusy(false);
    }
  };
  return (
    <Dialog open title={entry ? `Change ${entry.name}` : `A ${type} of your own`} onClose={() => !busy && close()} actions={<><Button aria-disabled={busy || undefined} onClick={close}>Cancel</Button><Button look="main" busy={busy} disabled={!ready} onClick={() => void save()}>{entry ? 'Save' : 'Add it'}</Button></>}>
      <Field label="Name" value={name} onChange={set('name')} placeholder={NAME[type]} maxLength={40} autoFocus onEnter={() => void save()} />
      {type !== 'flavor' && <Field label={type === 'pattern' ? 'Where you saw it (optional)' : 'Link (optional)'} inputMode="url" placeholder="https://" value={link} onChange={set('link')} maxLength={300} error={badLink || undefined} />}
      <Field label="In one line (optional)" value={line} onChange={set('line')} maxLength={140} />
      <Field label="What your agent should know" rows={5} help={TELL[type]} error={error || undefined} value={guidance} onChange={set('guidance')} maxLength={2000} onEnter={() => void save()} />
    </Dialog>
  );
}
