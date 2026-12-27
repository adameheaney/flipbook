import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTools } from '../shell/context';
import { ForAgent } from '../shell/ForAgent';
import { Field } from '../ui';
import { NOTE_MOST } from './picks';

const REST = 700;
type ChangeProps = { tag: string; note: string; unsaved: string | null; save: (note: string) => Promise<string>; send?: (text: string) => void };

export function Change({ tag, note, unsaved, save, send }: ChangeProps) {
  const { toasts } = useTools();
  const [text, setText] = useState(unsaved ?? note);
  const [error, setError] = useState('');
  const kept = useRef(note);
  const latest = useRef({ text, save });
  latest.current = { text, save };
  const says = useId();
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
    if (wrong && gone.current) toasts.show({ text: `What you wrote about ${tag} isn’t saved. ${wrong}`, bad: true });
    setError(wrong && `This isn’t saved yet. ${wrong}`);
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
  const title = send ? `Ask for a change to ${tag}` : `Change something in ${tag}`;
  const none = !text.trim();
  const go = () => {
    const said = latest.current.text.trim();
    void flush();
    if (said) send?.(said);
  };
  return (
    <section className="fb-change" onBlur={() => void flush()}>
      <h3>{title}</h3>
      <div className="fb-change-box">
        <Field label={title} rows={3} maxLength={NOTE_MOST} placeholder="Make the header calmer" value={text} aria-invalid={error ? true : undefined} aria-describedby={error || !send ? says : undefined} onEnter={go} onChange={(next) => {
          latest.current.text = next;
          setText(next);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => void flush(), REST);
        }} />
        {send && <div className="fb-change-do"><ForAgent look="main" disabled={none} onClick={go} /></div>}
      </div>
      {error ? <p id={says} data-bad role="alert">{error}</p> : !send && <p id={says}>Goes along with your picks.</p>}
    </section>
  );
}
