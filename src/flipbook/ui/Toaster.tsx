import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { TriangleAlert, Undo2, X } from '../icons';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { heardOf, previewOf, type Toasts } from './toasts';
import { topDialog } from './topDialog';

function Detail({ text, seeAll }: { text: string; seeAll: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [cut, setCut] = useState(false);
  const preview = previewOf(text);
  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => setCut(el.scrollHeight > el.clientHeight + 1);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [preview]);
  return (
    <>
      <div ref={box} className="fb-toast-detail">{preview}</div>
      {cut && <button type="button" className="fb-toast-all" onClick={seeAll}>See all</button>}
    </>
  );
}

export function Toaster({ toasts }: { toasts: Toasts }) {
  const t = useSyncExternalStore(toasts.subscribe, toasts.get);
  const [last, setLast] = useState(t);
  if (t && t !== last) setLast(t);
  const seen = t ?? last;
  const words = useRef<HTMLSpanElement>(null);
  const [long, setLong] = useState(0);
  const key = seen?.key;
  useLayoutEffect(() => {
    const el = words.current;
    if (el && key && el.offsetHeight > 2.5 * parseFloat(getComputedStyle(el).lineHeight)) setLong(key);
  }, [key]);
  const dialog = useSyncExternalStore(topDialog.subscribe, topDialog.get);
  const [all, setAll] = useState('');
  const cameFrom = useRef<HTMLElement | null>(null);
  const reading = useRef(false);
  useEffect(() => {
    if (reading.current && !all && document.activeElement === document.body && cameFrom.current?.isConnected) cameFrom.current.focus();
    reading.current = Boolean(all);
  }, [all]);
  const seeAll = (text: string) => {
    if (toasts.get() !== seen) return;
    setAll(text);
    toasts.close();
  };
  return (
    <>
      {createPortal(
        <div
          className="fb-toasts"
          onPointerMove={() => toasts.hold('pointer')}
          onPointerLeave={() => toasts.release('pointer')}
          onFocus={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) cameFrom.current = e.relatedTarget as HTMLElement | null;
            toasts.hold('focus');
          }}
          onBlur={() => toasts.release('focus')}
        >
          <div className="fb-toast-heard" role="status">{t && <span key={t.key}>{heardOf(t)}</span>}</div>
          {seen && (
            <div key={seen.key} className="fb-toast" data-bad={seen.bad || undefined} data-detail={Boolean(seen.detail) || undefined} data-long={(!seen.detail && Boolean(seen.action) && long === seen.key) || undefined} data-gone={!t || undefined} inert={!t} onTransitionEnd={(e) => !t && e.target === e.currentTarget && setLast(null)}>
              {seen.bad && <TriangleAlert aria-hidden />}
              {seen.detail ? (
                <div className="fb-toast-words">
                  <span>{seen.text}</span>
                  <Detail text={seen.detail} seeAll={() => seeAll(seen.detail!)} />
                </div>
              ) : (
                <span ref={words}>{seen.text}</span>
              )}
              {seen.action && (
                <button
                  type="button"
                  onClick={() => {
                    if (toasts.get() !== seen) return;
                    const { run } = seen.action!;
                    toasts.close();
                    run();
                  }}
                >
                  {seen.action.label === 'Undo' && <Undo2 aria-hidden />}
                  {seen.action.label}
                </button>
              )}
              <button type="button" className="fb-toast-close" aria-label="Dismiss" onClick={toasts.close}>
                <X aria-hidden />
              </button>
            </div>
          )}
        </div>,
        dialog ?? document.body,
      )}
      <Dialog open={Boolean(all)} title="What was copied" onClose={() => setAll('')} actions={<Button onClick={() => setAll('')}>Close</Button>}>
        <div className="fb-copied" role="region" aria-label="The copied text" tabIndex={0}>{all}</div>
      </Dialog>
    </>
  );
}
