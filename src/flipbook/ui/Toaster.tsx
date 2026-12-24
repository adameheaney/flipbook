import { useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { TriangleAlert, Undo2, X } from '../icons';
import type { Toasts } from './toasts';
import { topDialog } from './topDialog';

export function Toaster({ toasts }: { toasts: Toasts }) {
  const t = useSyncExternalStore(toasts.subscribe, toasts.get);
  const [last, setLast] = useState(t);
  if (t && t !== last) setLast(t);
  const seen = t ?? last;
  const dialog = useSyncExternalStore(topDialog.subscribe, topDialog.get);
  return createPortal(
    <div className="fb-toasts" role="status" onPointerMove={() => toasts.hold('pointer')} onPointerLeave={() => toasts.release('pointer')} onFocus={() => toasts.hold('focus')} onBlur={() => toasts.release('focus')}>
      {seen && (
        <div key={seen.key} className="fb-toast" data-bad={seen.bad || undefined} data-gone={!t || undefined} inert={!t} onTransitionEnd={(e) => !t && e.target === e.currentTarget && setLast(null)}>
          {seen.bad && <TriangleAlert aria-hidden />}
          <span>{seen.text}</span>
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
  );
}
