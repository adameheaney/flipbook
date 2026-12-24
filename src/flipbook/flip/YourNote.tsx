import { useCallback, useEffect, useRef, useState } from 'react';
import { Copy } from '../icons';
import { useTools } from '../shell/context';
import { Button, Field } from '../ui';
import { NOTE_MOST } from './picks';

const REST = 700;
type NoteProps = { tag: string; note: string; unsaved: string | null; save: (note: string) => Promise<string>; ask?: () => void };

export function YourNote({ tag, note, unsaved, save, ask }: NoteProps) {
  const { toasts } = useTools();
  const [text, setText] = useState(unsaved ?? note);
  const [error, setError] = useState('');
  const kept = useRef(note);
  const latest = useRef({ text, save });
  latest.current = { text, save };
  const gone = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const now = latest.current.text.trim();
    if (now === kept.current) return;
    const was = kept.current;
    kept.current = now;
    const wrong = await latest.current.save(now);
    if (wrong && kept.current === now) kept.current = was;
    if (wrong && gone.current) toasts.show({ text: `Your note on ${tag} isn’t saved. ${wrong}`, bad: true });
    setError(wrong && `This note isn’t saved yet. ${wrong}`);
  }, [toasts, tag]);
  useEffect(() => {
    gone.current = false;
    void flush();
    return () => {
      gone.current = true;
      void flush();
    };
  }, [flush]);
  useEffect(() => {
    if (note === kept.current || latest.current.text.trim() !== kept.current) return;
    kept.current = note;
    setText(note);
  }, [note]);
  return (
    <section className="fb-your-note" onBlur={() => void flush()}>
      <h3>Your note on {tag}</h3>
      <Field label={`Your note on ${tag}`} rows={3} maxLength={NOTE_MOST} placeholder="What to keep, and what to change" help="Your agent reads it with your next request." value={text} error={error} onEnter={() => void flush()} onChange={(next) => {
        latest.current.text = next;
        setText(next);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => void flush(), REST);
      }} />
      {ask && text.trim() && (
        <div className="fb-side-do">
          <Button icon={Copy} onClick={ask}>Copy request</Button>
        </div>
      )}
    </section>
  );
}
